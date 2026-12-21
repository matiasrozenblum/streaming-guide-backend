import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AnalyticsEvent } from '../entities/analytics-event.entity';
import { RAW_RETENTION_DAYS } from '../rollup/analytics-rollup.service';

const TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * Outcomes of `recap_share` that mean the placa left our hands: posted from the
 * share sheet, downloaded, or the link copied. `fallback` counts too — the
 * share sheet could not open, so the placa was downloaded instead.
 * `cancelled` and `error` are attempts, not shares.
 */
export const RECAP_SHARE_DONE = ['shared', 'saved', 'copied', 'fallback'];

/** Every event the funnel reads. Kept in one place so the query and the docs agree. */
export const RECAP_FUNNEL_EVENTS = [
  'recap_view',
  'recap_period_change',
  'recap_placa_view',
  'recap_share',
  'recap_push_open',
  'recap_signed_out_view',
  'recap_signup_click',
  'recap_signup_complete',
];

export interface RecapFunnelStep {
  id: string;
  label: string;
  people: number;
}

export interface RecapFunnelBreakdown {
  key: string;
  events: number;
  people: number;
}

export interface RecapFunnel {
  from: string;
  to: string;
  /**
   * Oldest raw event still kept. The funnel needs per-person, per-property
   * detail that only the raw table has, and that table is pruned after
   * RAW_RETENTION_DAYS — a range reaching further back is silently shorter.
   */
  retained_since: string | null;
  retention_days: number;
  /** Nested: each step is a subset of the one before it. */
  steps: RecapFunnelStep[];
  /**
   * Opens of Mi resumen — web page views of /mi-resumen and the app's screen of
   * the same name — split by whether there was a session.
   */
  visits: { signed_in: number; anonymous: number; events: number };
  signed_out: {
    viewed: number;
    signup_clicked: number;
    signup_completed: number;
  };
  push_opened: number;
  period_changes: { events: number; people: number };
  views_by_state: RecapFunnelBreakdown[];
  share_outcomes: RecapFunnelBreakdown[];
  share_targets: RecapFunnelBreakdown[];
  placas: RecapFunnelBreakdown[];
}

/**
 * Who opens Mi resumen and how far they get.
 *
 * A person is the account when there is one and the install otherwise: the
 * recap needs a session, but the signed-out pitch and the page views do not.
 */
@Injectable()
export class AnalyticsRecapFunnelService {
  constructor(
    @InjectRepository(AnalyticsEvent)
    private readonly eventRepository: Repository<AnalyticsEvent>,
  ) {}

  async getFunnel(
    from: string,
    to: string,
    platform?: string,
  ): Promise<RecapFunnel> {
    // $1/$2 are calendar days in Argentina; the window is [from 00:00, to+1 00:00).
    const params: unknown[] = [from, to];
    let platformClause = '';
    if (platform) {
      params.push(platform);
      platformClause = `AND e.platform = $${params.length}`;
    }

    const scoped = `
      FROM analytics_event e
      WHERE e.occurred_at >= ($1::date)::timestamp AT TIME ZONE '${TIMEZONE}'
        AND e.occurred_at < ($2::date + 1)::timestamp AT TIME ZONE '${TIMEZONE}'
        ${platformClause}`;

    const actor = `COALESCE('u' || e.user_id::text, 'd' || e.device_id)`;
    const query = (sql: string) => this.eventRepository.query(sql, params);

    const [
      steps,
      visits,
      totals,
      byState,
      outcomes,
      targets,
      placas,
      retained,
    ] = await Promise.all([
      this.eventRepository.query(
        `
          WITH per_actor AS (
            SELECT ${actor} AS actor,
              bool_or(e.event_name = 'recap_view') AS viewed,
              bool_or(e.event_name = 'recap_view' AND e.properties->>'state' = 'data') AS had_data,
              bool_or(e.event_name IN ('recap_placa_view', 'recap_period_change', 'recap_share')) AS interacted,
              bool_or(e.event_name = 'recap_share') AS tried_share,
              bool_or(e.event_name = 'recap_share'
                AND e.properties->>'outcome' = ANY($${params.length + 1})) AS shared
            ${scoped}
              AND e.event_name IN ('recap_view', 'recap_placa_view', 'recap_period_change', 'recap_share')
            GROUP BY 1
          )
          SELECT
            COUNT(*) FILTER (WHERE viewed) AS viewed,
            COUNT(*) FILTER (WHERE viewed AND had_data) AS had_data,
            COUNT(*) FILTER (WHERE viewed AND had_data AND interacted) AS interacted,
            COUNT(*) FILTER (WHERE viewed AND had_data AND tried_share) AS tried_share,
            COUNT(*) FILTER (WHERE viewed AND had_data AND tried_share AND shared) AS shared
          FROM per_actor`,
        [...params, RECAP_SHARE_DONE],
      ),
      query(`
          SELECT
            COUNT(*) AS events,
            COUNT(DISTINCT e.user_id) AS signed_in,
            COUNT(DISTINCT e.device_id) FILTER (WHERE e.user_id IS NULL) AS anonymous
          ${scoped}
            AND (
              (e.event_name = '$pageview'
                AND e.properties->>'page_path' LIKE '/mi-resumen%')
              OR (e.event_name = '$screen'
                AND e.properties->>'screen_name' = 'Mi resumen')
            )`),
      query(`
          SELECT e.event_name, COUNT(*) AS events, COUNT(DISTINCT ${actor}) AS people
          ${scoped}
            AND e.event_name IN ('recap_period_change', 'recap_push_open',
                                 'recap_signed_out_view', 'recap_signup_click',
                                 'recap_signup_complete')
          GROUP BY 1`),
      this.breakdown(scoped, actor, params, 'recap_view', 'state'),
      this.breakdown(scoped, actor, params, 'recap_share', 'outcome'),
      this.breakdown(scoped, actor, params, 'recap_share', 'target'),
      this.breakdown(scoped, actor, params, 'recap_placa_view', 'kind'),
      this.eventRepository.query(
        `SELECT MIN(occurred_at) AS since FROM analytics_event`,
      ),
    ]);

    const row = (steps as Array<Record<string, string>>)[0] ?? {};
    const v = (visits as Array<Record<string, string>>)[0] ?? {};
    const total = (name: string) =>
      (
        totals as Array<{ event_name: string; events: string; people: string }>
      ).find((t) => t.event_name === name);

    const since = (retained as Array<{ since: Date | string | null }>)[0]
      ?.since;

    return {
      from,
      to,
      retained_since: since ? new Date(since).toISOString().slice(0, 10) : null,
      retention_days: RAW_RETENTION_DAYS,
      steps: [
        {
          id: 'viewed',
          label: 'Abrió Mi resumen',
          people: Number(row.viewed ?? 0),
        },
        {
          id: 'had_data',
          label: 'Tenía resumen',
          people: Number(row.had_data ?? 0),
        },
        {
          id: 'interacted',
          label: 'Interactuó',
          people: Number(row.interacted ?? 0),
        },
        {
          id: 'tried_share',
          label: 'Intentó compartir',
          people: Number(row.tried_share ?? 0),
        },
        { id: 'shared', label: 'Compartió', people: Number(row.shared ?? 0) },
      ],
      visits: {
        events: Number(v.events ?? 0),
        signed_in: Number(v.signed_in ?? 0),
        anonymous: Number(v.anonymous ?? 0),
      },
      signed_out: {
        viewed: Number(total('recap_signed_out_view')?.people ?? 0),
        signup_clicked: Number(total('recap_signup_click')?.people ?? 0),
        signup_completed: Number(total('recap_signup_complete')?.people ?? 0),
      },
      push_opened: Number(total('recap_push_open')?.people ?? 0),
      period_changes: {
        events: Number(total('recap_period_change')?.events ?? 0),
        people: Number(total('recap_period_change')?.people ?? 0),
      },
      views_by_state: byState,
      share_outcomes: outcomes,
      share_targets: targets,
      placas,
    };
  }

  /** Events and people for one event, grouped by one of its properties. */
  private async breakdown(
    scoped: string,
    actor: string,
    params: unknown[],
    event: string,
    property: string,
  ): Promise<RecapFunnelBreakdown[]> {
    // Both are literals from this file, never user input.
    const rows: Array<{ key: string | null; events: string; people: string }> =
      await this.eventRepository.query(
        `SELECT e.properties->>'${property}' AS key,
                COUNT(*) AS events,
                COUNT(DISTINCT ${actor}) AS people
         ${scoped}
           AND e.event_name = '${event}'
         GROUP BY 1
         ORDER BY 2 DESC`,
        params,
      );
    return rows.map((r) => ({
      key: r.key ?? 'desconocido',
      events: Number(r.events),
      people: Number(r.people),
    }));
  }
}
