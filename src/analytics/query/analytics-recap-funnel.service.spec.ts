import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnalyticsEvent } from '../entities/analytics-event.entity';
import {
  AnalyticsRecapFunnelService,
  RECAP_SHARE_DONE,
} from './analytics-recap-funnel.service';

describe('AnalyticsRecapFunnelService', () => {
  let service: AnalyticsRecapFunnelService;
  let query: jest.Mock;

  /** Answers each query by what it is asking for, so call order does not matter. */
  function answer(sql: string): unknown[] {
    if (sql.includes('WITH per_actor')) {
      return [
        {
          viewed: '10',
          had_data: '7',
          interacted: '5',
          tried_share: '3',
          shared: '2',
        },
      ];
    }
    if (sql.includes("'$pageview'")) {
      return [{ events: '40', signed_in: '9', anonymous: '25' }];
    }
    if (sql.includes('GROUP BY 1') && sql.includes('recap_push_open')) {
      return [
        { event_name: 'recap_period_change', events: '6', people: '4' },
        { event_name: 'recap_push_open', events: '3', people: '3' },
        { event_name: 'recap_signed_out_view', events: '30', people: '25' },
        { event_name: 'recap_signup_click', events: '2', people: '2' },
        { event_name: 'recap_signup_complete', events: '1', people: '1' },
      ];
    }
    if (sql.includes("properties->>'outcome'") && sql.includes('AS key')) {
      return [
        { key: 'cancelled', events: '2', people: '2' },
        { key: 'shared', events: '1', people: '1' },
      ];
    }
    if (sql.includes("properties->>'state'") && sql.includes('AS key')) {
      return [{ key: null, events: '1', people: '1' }];
    }
    if (sql.includes('MIN(occurred_at)')) {
      return [{ since: new Date('2026-11-13T03:00:00Z') }];
    }
    return [];
  }

  beforeEach(async () => {
    query = jest.fn((sql: string) => Promise.resolve(answer(sql)));
    const module = await Test.createTestingModule({
      providers: [
        AnalyticsRecapFunnelService,
        { provide: getRepositoryToken(AnalyticsEvent), useValue: { query } },
      ],
    }).compile();
    service = module.get(AnalyticsRecapFunnelService);
  });

  it('returns the nested steps in order', async () => {
    const funnel = await service.getFunnel('2026-12-01', '2026-12-21');
    expect(funnel.steps.map((s) => [s.id, s.people])).toEqual([
      ['viewed', 10],
      ['had_data', 7],
      ['interacted', 5],
      ['tried_share', 3],
      ['shared', 2],
    ]);
  });

  it('maps visits, signed-out, push and period changes', async () => {
    const funnel = await service.getFunnel('2026-12-01', '2026-12-21');
    expect(funnel.visits).toEqual({ events: 40, signed_in: 9, anonymous: 25 });
    expect(funnel.signed_out).toEqual({
      viewed: 25,
      signup_clicked: 2,
      signup_completed: 1,
    });
    expect(funnel.push_opened).toBe(3);
    expect(funnel.period_changes).toEqual({ events: 6, people: 4 });
    expect(funnel.retained_since).toBe('2026-11-13');
  });

  it('labels a missing property instead of returning null', async () => {
    const funnel = await service.getFunnel('2026-12-01', '2026-12-21');
    expect(funnel.views_by_state).toEqual([
      { key: 'desconocido', events: 1, people: 1 },
    ]);
    expect(funnel.share_outcomes[0]).toEqual({
      key: 'cancelled',
      events: 2,
      people: 2,
    });
  });

  it('passes the successful outcomes as a parameter after the range', async () => {
    await service.getFunnel('2026-12-01', '2026-12-21');
    const call = query.mock.calls.find(([sql]) =>
      sql.includes('WITH per_actor'),
    );
    expect(call?.[1]).toEqual(['2026-12-01', '2026-12-21', RECAP_SHARE_DONE]);
    expect(call?.[0]).toContain('= ANY($3)');
  });

  it('filters by platform as a bound parameter, never interpolated', async () => {
    await service.getFunnel('2026-12-01', '2026-12-21', 'web');
    const call = query.mock.calls.find(([sql]) =>
      sql.includes('WITH per_actor'),
    );
    expect(call?.[0]).toContain('e.platform = $3');
    expect(call?.[0]).toContain('= ANY($4)');
    expect(call?.[1]).toEqual([
      '2026-12-01',
      '2026-12-21',
      'web',
      RECAP_SHARE_DONE,
    ]);
    expect(call?.[0]).not.toContain("'web'");
  });
});
