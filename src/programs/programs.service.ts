import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Program } from './programs.entity';
import { ProgramVisibilityBatch } from './program-visibility-batch.entity';
import { ProgramVisibilityBatchItem } from './program-visibility-batch-item.entity';
import { CreateProgramDto } from './dto/create-program.dto';
import { CreateBulkProgramsDto } from './dto/create-bulk-programs.dto';
import { UpdateProgramDto } from './dto/update-program.dto';
import { BulkUpdateProgramVisibilityDto } from './dto/bulk-update-program-visibility.dto';
import { Panelist } from '../panelists/panelists.entity';
import { Channel } from '../channels/channels.entity';
import { Schedule } from '../schedules/schedules.entity';
import { RedisService } from '../redis/redis.service';
import { WeeklyOverridesService } from '../schedules/weekly-overrides.service';
import { SchedulesService } from '../schedules/schedules.service';
import { NotifyAndRevalidateUtil } from '../utils/notify-and-revalidate.util';

const FRONTEND_URL =
  process.env.FRONTEND_URL || 'https://staging.laguiadelstreaming.com';
const REVALIDATE_SECRET = process.env.REVALIDATE_SECRET || 'changeme';

export interface VisibilityBatchSummary extends ProgramVisibilityBatch {
  /** `partial`: se revirtieron algunos canales pero no todos. */
  status: 'active' | 'partial' | 'reverted';
  channels: {
    /** null: items migrados cuyo programa ya no existía. */
    channel_id: number | null;
    /** Programas que cambió la operación en ese canal (0 = el canal no tenía nada que cambiar). */
    program_count: number;
    reverted_count: number;
    /** Cuándo quedó revertido el canal entero; null si falta alguno. */
    reverted_at: Date | null;
  }[];
}

@Injectable()
export class ProgramsService {
  private notifyUtil: NotifyAndRevalidateUtil;

  constructor(
    @InjectRepository(Program)
    private programsRepository: Repository<Program>,
    @InjectRepository(Panelist)
    private panelistsRepository: Repository<Panelist>,
    @InjectRepository(Channel)
    private channelsRepository: Repository<Channel>,
    @InjectRepository(Schedule)
    private schedulesRepository: Repository<Schedule>,
    @InjectRepository(ProgramVisibilityBatch)
    private visibilityBatchRepository: Repository<ProgramVisibilityBatch>,
    @InjectRepository(ProgramVisibilityBatchItem)
    private visibilityBatchItemRepository: Repository<ProgramVisibilityBatchItem>,
    private redisService: RedisService,
    private weeklyOverridesService: WeeklyOverridesService,
    @Inject(forwardRef(() => SchedulesService))
    private schedulesService: SchedulesService,
  ) {
    this.notifyUtil = new NotifyAndRevalidateUtil(
      this.redisService,
      FRONTEND_URL,
      REVALIDATE_SECRET,
    );
  }

  async create(createProgramDto: CreateProgramDto): Promise<any> {
    const channelId = createProgramDto.channel_id;

    const channel = await this.channelsRepository.findOne({
      where: { id: channelId },
    });
    if (!channel) {
      throw new NotFoundException(`Channel with ID ${channelId} not found`);
    }

    const program = this.programsRepository.create(createProgramDto);
    program.channel = channel;
    const savedProgram = await this.programsRepository.save(program);

    // Clear caches
    await this.redisService.del(['schedules:week:complete', 'programs:all']);

    // Warm cache asynchronously (non-blocking)
    this.schedulesService.debouncedWarmSchedulesCache();

    // Notify and revalidate
    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'program_created',
      entity: 'program',
      entityId: savedProgram.id,
      payload: { program: savedProgram },
      revalidatePaths: ['/', `/programs/${savedProgram.id}`],
    });

    return {
      id: savedProgram.id,
      name: savedProgram.name,
      description: savedProgram.description,
      panelists: savedProgram.panelists,
      logo_url: savedProgram.logo_url,
      youtube_url: savedProgram.youtube_url,
      is_live: savedProgram.is_live,
      stream_url: savedProgram.stream_url,
      is_visible: savedProgram.is_visible,
      is_premiere: savedProgram.is_premiere,
      channel_id: savedProgram.channel?.id,
      channel_name: savedProgram.channel?.name || null,
      style_override: savedProgram.style_override,
      link_group_id: savedProgram.link_group_id ?? null,
    };
  }

  async createBulk(dto: CreateBulkProgramsDto): Promise<any[]> {
    const channelResultsUnordered = await this.channelsRepository.find({
      where: { id: In(dto.channel_ids) },
    });

    const channelResults = dto.channel_ids.map(
      (id) => channelResultsUnordered.find((c) => c.id === id) ?? null,
    );

    const missingIds = dto.channel_ids.filter((_, i) => !channelResults[i]);
    if (missingIds.length > 0) {
      throw new NotFoundException(
        `Channels not found: ${missingIds.join(', ')}`,
      );
    }

    const channels = channelResults as NonNullable<
      (typeof channelResults)[0]
    >[];

    // Generate a shared UUID when creating for multiple channels so programs are linked
    const linkGroupId = dto.channel_ids.length > 1 ? randomUUID() : null;

    // Batch-create one Program entity per channel
    const programs = channels.map((channel) =>
      this.programsRepository.create({
        name: dto.name,
        description: dto.description,
        logo_url: dto.logo_url ?? null,
        youtube_url: dto.youtube_url ?? null,
        style_override: dto.style_override ?? null,
        is_visible: dto.is_visible ?? true,
        is_premiere: dto.is_premiere ?? false,
        link_group_id: linkGroupId,
        channel,
      }),
    );

    const savedPrograms = await this.programsRepository.save(programs);

    // Assign panelists to all created programs if provided
    if (dto.panelist_ids && dto.panelist_ids.length > 0) {
      // Batch fetch: evita N+1 (un findOne por panelista)
      const validPanelists = await this.panelistsRepository.find({
        where: { id: In(dto.panelist_ids) },
      });
      if (validPanelists.length > 0) {
        for (const program of savedPrograms) {
          program.panelists = validPanelists;
        }
        await this.programsRepository.save(savedPrograms);
      }
    }

    // Create schedules for each program if provided (skip link propagation — all programs handled here)
    if (dto.schedules && dto.schedules.length > 0) {
      const allSchedules: Schedule[] = [];
      for (const program of savedPrograms) {
        for (const scheduleDto of dto.schedules) {
          allSchedules.push(
            this.schedulesRepository.create({
              day_of_week: scheduleDto.dayOfWeek ?? null,
              start_time: scheduleDto.startTime,
              end_time: scheduleDto.endTime,
              schedule_type: (scheduleDto.scheduleType as any) ?? 'weekly',
              week_number_in_month: scheduleDto.weekNumberInMonth ?? null,
              specific_date: scheduleDto.specificDate ?? null,
              program,
            }),
          );
        }
      }
      if (allSchedules.length > 0) {
        await this.schedulesRepository.save(allSchedules);

        // Notify for schedules created in bulk
        await this.notifyUtil.notifyAndRevalidate({
          eventType: 'schedules_bulk_created',
          entity: 'schedule',
          entityId: 'bulk',
          payload: { count: allSchedules.length },
          revalidatePaths: ['/'],
        });
      }
    }

    // Clear caches once for all created programs
    await this.redisService.del(['schedules:week:complete', 'programs:all']);
    this.schedulesService.debouncedWarmSchedulesCache();

    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'programs_bulk_created',
      entity: 'program',
      entityId: 'bulk',
      payload: { count: savedPrograms.length },
      revalidatePaths: ['/'],
    });

    return savedPrograms.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      logo_url: p.logo_url,
      youtube_url: p.youtube_url,
      is_live: p.is_live,
      stream_url: p.stream_url,
      is_visible: p.is_visible,
      is_premiere: p.is_premiere,
      channel_id: p.channel?.id,
      channel_name: p.channel?.name || null,
      style_override: p.style_override,
      link_group_id: p.link_group_id ?? null,
    }));
  }

  async findAll(): Promise<any[]> {
    const cacheKey = 'programs:all';
    const cached = await this.redisService.get<any[]>(cacheKey);
    if (cached) return cached;

    const programs = await this.programsRepository
      .createQueryBuilder('program')
      .leftJoinAndSelect('program.channel', 'channel')
      .leftJoinAndSelect('program.panelists', 'panelists')
      .orderBy('panelists.id', 'ASC')
      .getMany();
    const result = programs.map((program) => ({
      id: program.id,
      name: program.name,
      description: program.description,
      panelists: program.panelists,
      logo_url: program.logo_url,
      youtube_url: program.youtube_url,
      is_live: program.is_live,
      stream_url: program.stream_url,
      is_visible: program.is_visible,
      is_premiere: program.is_premiere,
      channel_id: program.channel?.id,
      channel_name: program.channel?.name || null,
      style_override: program.style_override,
      link_group_id: program.link_group_id ?? null,
    }));
    await this.redisService.set(cacheKey, result, 300);
    return result;
  }

  async findOne(id: number): Promise<any> {
    const cacheKey = `programs:${id}`;
    const cached = await this.redisService.get<any>(cacheKey);
    if (cached) return cached;

    const program = await this.programsRepository
      .createQueryBuilder('program')
      .leftJoinAndSelect('program.channel', 'channel')
      .leftJoinAndSelect('program.panelists', 'panelists')
      .where('program.id = :id', { id })
      .orderBy('panelists.id', 'ASC')
      .getOne();
    if (!program) {
      throw new NotFoundException(`Program with ID ${id} not found`);
    }
    const result = {
      id: program.id,
      name: program.name,
      description: program.description,
      panelists: program.panelists,
      logo_url: program.logo_url,
      youtube_url: program.youtube_url,
      is_live: program.is_live,
      stream_url: program.stream_url,
      is_visible: program.is_visible,
      is_premiere: program.is_premiere,
      channel_id: program.channel?.id,
      channel_name: program.channel?.name || null,
      style_override: program.style_override,
      link_group_id: program.link_group_id ?? null,
    };
    await this.redisService.set(cacheKey, result, 300);
    return result;
  }

  /**
   * Cambia `is_visible` en bloque. A diferencia de `update`, NO propaga a los programas
   * vinculados por `link_group_id`: el alcance es exactamente lo pedido, para que ocultar un
   * canal no vacíe otro que comparte programas.
   *
   * Solo toca los programas que cambian (los que ya tenían el valor pedido quedan igual) y
   * deja la operación registrada en `program_visibility_batch` para poder revertirla.
   */
  async bulkUpdateVisibility(
    dto: BulkUpdateProgramVisibilityDto,
    userId?: number,
  ): Promise<{
    batch_id: number | null;
    updated: number;
    program_ids: number[];
  }> {
    const channelIds = dto.channel_ids ?? [];
    const programIds = dto.program_ids ?? [];

    if (channelIds.length === 0 && programIds.length === 0) {
      throw new BadRequestException(
        'Hay que indicar channel_ids o program_ids',
      );
    }

    if (channelIds.length > 0) {
      const found = await this.channelsRepository.find({
        where: { id: In(channelIds) },
        select: ['id'],
      });
      const foundIds = new Set(found.map((c) => c.id));
      const missing = channelIds.filter((id) => !foundIds.has(id));
      if (missing.length > 0) {
        throw new NotFoundException(
          `Channels not found: ${missing.join(', ')}`,
        );
      }
    }

    const scope = [
      ...(channelIds.length > 0 ? [{ channel: { id: In(channelIds) } }] : []),
      ...(programIds.length > 0 ? [{ id: In(programIds) }] : []),
    ];
    const toUpdate = await this.programsRepository.find({
      where: scope.map((s) => ({ ...s, is_visible: Not(dto.is_visible) })),
      relations: { channel: true },
      select: { id: true, channel: { id: true } },
    });
    const ids = toUpdate.map((p) => p.id);

    if (ids.length === 0) {
      return { batch_id: null, updated: 0, program_ids: [] };
    }

    const batch = await this.programsRepository.manager.transaction(
      async (em) => {
        await em.update(
          Program,
          { id: In(ids) },
          { is_visible: dto.is_visible },
        );
        const saved = await em.save(
          em.create(ProgramVisibilityBatch, {
            is_visible: dto.is_visible,
            channel_ids: channelIds,
            program_ids: ids,
            created_by: userId ?? null,
          }),
        );
        await em.insert(
          ProgramVisibilityBatchItem,
          toUpdate.map((p) => ({
            batch_id: saved.id,
            program_id: p.id,
            channel_id: p.channel?.id ?? null,
          })),
        );
        return saved;
      },
    );

    await this.afterVisibilityChange(ids, dto.is_visible);

    return { batch_id: batch.id, updated: ids.length, program_ids: ids };
  }

  /**
   * Últimas operaciones en bloque, la más nueva primero, con el desglose por canal que usa el
   * backoffice para revertir canal por canal.
   */
  async findVisibilityBatches(limit = 20): Promise<VisibilityBatchSummary[]> {
    const batches = await this.visibilityBatchRepository.find({
      order: { created_at: 'DESC', id: 'DESC' },
      take: limit,
    });
    if (batches.length === 0) return [];

    const items = await this.visibilityBatchItemRepository.find({
      where: { batch_id: In(batches.map((b) => b.id)) },
    });
    const itemsByBatch = new Map<number, ProgramVisibilityBatchItem[]>();
    for (const item of items) {
      const list = itemsByBatch.get(item.batch_id) ?? [];
      list.push(item);
      itemsByBatch.set(item.batch_id, list);
    }

    return batches.map((batch) => {
      const batchItems = itemsByBatch.get(batch.id) ?? [];
      // Primero los canales pedidos, en su orden (aunque no hayan cambiado nada), después los
      // que aparecen solo por program_ids.
      const channelOrder: (number | null)[] = [...batch.channel_ids];
      for (const item of batchItems) {
        if (!channelOrder.includes(item.channel_id)) {
          channelOrder.push(item.channel_id);
        }
      }
      const channels = channelOrder.map((channelId) => {
        const forChannel = batchItems.filter((i) => i.channel_id === channelId);
        const reverted = forChannel.filter((i) => i.reverted_at);
        const fullyReverted =
          forChannel.length > 0 && reverted.length === forChannel.length;
        return {
          channel_id: channelId,
          program_count: forChannel.length,
          reverted_count: reverted.length,
          reverted_at: fullyReverted
            ? new Date(
                Math.max(...reverted.map((i) => i.reverted_at!.getTime())),
              )
            : null,
        };
      });
      const anyReverted = batchItems.some((i) => i.reverted_at);
      const status: VisibilityBatchSummary['status'] = batch.reverted_at
        ? 'reverted'
        : anyReverted
          ? 'partial'
          : 'active';
      return { ...batch, status, channels };
    });
  }

  /**
   * Deshace una operación en bloque, entera o solo para algunos canales: aplica el valor
   * contrario a sus programas pendientes. Solo toca los que siguen como los dejó la operación;
   * si alguno se cambió a mano después, se respeta. La operación queda revertida del todo
   * cuando no le queda ningún programa pendiente.
   */
  async revertVisibilityBatch(
    batchId: number,
    channelIds?: number[],
    userId?: number,
  ): Promise<{
    batch_id: number;
    updated: number;
    program_ids: number[];
    fully_reverted: boolean;
  }> {
    const batch = await this.visibilityBatchRepository.findOne({
      where: { id: batchId },
    });
    if (!batch) {
      throw new NotFoundException(`Visibility batch ${batchId} not found`);
    }
    if (batch.reverted_at) {
      throw new ConflictException(
        `Visibility batch ${batchId} was already reverted`,
      );
    }

    const byChannel = channelIds && channelIds.length > 0;
    const scopedItems = await this.visibilityBatchItemRepository.find({
      where: {
        batch_id: batch.id,
        ...(byChannel ? { channel_id: In(channelIds) } : {}),
      },
    });

    if (byChannel) {
      const present = new Set(scopedItems.map((i) => i.channel_id));
      const missing = channelIds.filter((id) => !present.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(
          `Visibility batch ${batchId} did not change programs of channels: ${missing.join(', ')}`,
        );
      }
    }

    const pending = scopedItems.filter((i) => !i.reverted_at);
    if (byChannel && pending.length === 0) {
      throw new ConflictException(
        `Visibility batch ${batchId} was already reverted for those channels`,
      );
    }

    const restoredValue = !batch.is_visible;
    const pendingProgramIds = pending.map((i) => i.program_id);
    const toRevert = pendingProgramIds.length
      ? await this.programsRepository.find({
          where: { id: In(pendingProgramIds), is_visible: batch.is_visible },
          select: ['id'],
        })
      : [];
    const ids = toRevert.map((p) => p.id);

    const fullyReverted = await this.programsRepository.manager.transaction(
      async (em) => {
        const now = new Date();
        if (ids.length > 0) {
          await em.update(
            Program,
            { id: In(ids) },
            { is_visible: restoredValue },
          );
        }
        if (pending.length > 0) {
          await em.update(
            ProgramVisibilityBatchItem,
            { id: In(pending.map((i) => i.id)) },
            { reverted_at: now, reverted_by: userId ?? null },
          );
        }
        const remaining = await em.count(ProgramVisibilityBatchItem, {
          where: { batch_id: batch.id, reverted_at: IsNull() },
        });
        if (remaining > 0) return false;
        await em.update(
          ProgramVisibilityBatch,
          { id: batch.id },
          { reverted_at: now, reverted_by: userId ?? null },
        );
        return true;
      },
    );

    if (ids.length > 0) {
      await this.afterVisibilityChange(ids, restoredValue);
    }

    return {
      batch_id: batch.id,
      updated: ids.length,
      program_ids: ids,
      fully_reverted: fullyReverted,
    };
  }

  /** Mismo tratamiento de cache/front que `update`, para muchos programas a la vez. */
  private async afterVisibilityChange(ids: number[], isVisible: boolean) {
    await this.redisService.del([
      'schedules:week:complete',
      'programs:all',
      ...ids.map((id) => `programs:${id}`),
    ]);

    this.schedulesService.debouncedWarmSchedulesCache();

    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'programs_visibility_updated',
      entity: 'program',
      entityId: 'bulk',
      payload: { is_visible: isVisible, program_ids: ids },
      revalidatePaths: ['/', ...ids.map((id) => `/programs/${id}`)],
    });
  }

  async update(id: number, updateProgramDto: UpdateProgramDto): Promise<any> {
    const program = await this.findProgramEntity(id);

    // Handle channel_id update separately
    if (updateProgramDto.channel_id !== undefined) {
      const newChannel = await this.channelsRepository.findOne({
        where: { id: updateProgramDto.channel_id },
      });
      if (!newChannel) {
        throw new NotFoundException(
          `Channel with ID ${updateProgramDto.channel_id} not found`,
        );
      }
      program.channel = newChannel;
      const { channel_id, ...updateData } = updateProgramDto;
      Object.assign(program, updateData);
    } else {
      Object.assign(program, updateProgramDto);
    }

    const updatedProgram = await this.programsRepository.save(program);

    // Propagate metadata changes to all linked programs (never propagate channel_id)
    if (updatedProgram.link_group_id) {
      const { channel_id: _cid, ...fieldsToPropagate } = updateProgramDto;
      const linkedPrograms = await this.programsRepository.find({
        where: { link_group_id: updatedProgram.link_group_id },
        relations: ['channel'],
      });
      const othersToUpdate = linkedPrograms.filter((p) => p.id !== id);
      if (othersToUpdate.length > 0) {
        for (const linked of othersToUpdate) {
          Object.assign(linked, fieldsToPropagate);
        }
        await this.programsRepository.save(othersToUpdate);
        await this.redisService.del(
          othersToUpdate.map((p) => `programs:${p.id}`),
        );
      }
    }

    // Clear caches
    await this.redisService.del([
      'schedules:week:complete',
      'programs:all',
      `programs:${id}`,
    ]);

    // Warm cache asynchronously (non-blocking)
    this.schedulesService.debouncedWarmSchedulesCache();

    // Notify and revalidate
    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'program_updated',
      entity: 'program',
      entityId: updatedProgram.id,
      payload: { program: updatedProgram },
      revalidatePaths: ['/', `/programs/${updatedProgram.id}`],
    });

    return {
      id: updatedProgram.id,
      name: updatedProgram.name,
      description: updatedProgram.description,
      panelists: updatedProgram.panelists,
      logo_url: updatedProgram.logo_url,
      youtube_url: updatedProgram.youtube_url,
      is_live: updatedProgram.is_live,
      stream_url: updatedProgram.stream_url,
      is_visible: updatedProgram.is_visible,
      is_premiere: updatedProgram.is_premiere,
      channel_id: updatedProgram.channel?.id,
      channel_name: updatedProgram.channel?.name || null,
      style_override: updatedProgram.style_override,
      link_group_id: updatedProgram.link_group_id ?? null,
    };
  }

  async remove(id: number, deleteLinked = false): Promise<void> {
    const program = await this.programsRepository.findOne({
      where: { id },
      relations: ['schedules'],
    });
    if (!program) {
      throw new NotFoundException(`Program with ID ${id} not found`);
    }

    // If deleteLinked, delete every program in the group (including this one)
    if (deleteLinked && program.link_group_id) {
      const group = await this.programsRepository.find({
        where: { link_group_id: program.link_group_id },
        select: ['id'],
      });
      await Promise.all(group.map((p) => this.remove(p.id, false)));
      return;
    }

    const scheduleIds = (program.schedules || []).map((s) => s.id);
    await this.weeklyOverridesService.deleteOverridesForProgram(
      id,
      scheduleIds,
    );
    const result = await this.programsRepository.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Program with ID ${id} not found`);
    }

    // Clear caches
    await this.redisService.del([
      'schedules:week:complete',
      'programs:all',
      `programs:${id}`,
    ]);

    // Warm cache asynchronously (non-blocking)
    this.schedulesService.debouncedWarmSchedulesCache();

    // Notify and revalidate
    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'program_deleted',
      entity: 'program',
      entityId: id,
      payload: {},
      revalidatePaths: ['/'],
    });
  }

  private async findProgramEntity(id: number): Promise<Program> {
    const program = await this.programsRepository
      .createQueryBuilder('program')
      .leftJoinAndSelect('program.channel', 'channel')
      .leftJoinAndSelect('program.panelists', 'panelists')
      .where('program.id = :id', { id })
      .orderBy('panelists.id', 'ASC')
      .getOne();
    if (!program) {
      throw new NotFoundException(`Program with ID ${id} not found`);
    }
    return program;
  }

  async addPanelist(programId: number, panelistId: number): Promise<void> {
    const program = await this.findProgramEntity(programId);

    const panelist = await this.panelistsRepository.findOne({
      where: { id: panelistId },
    });
    if (!panelist) {
      throw new NotFoundException(`Panelist with ID ${panelistId} not found`);
    }

    if (!program.panelists) program.panelists = [];
    if (!program.panelists.some((p) => p.id === panelist.id)) {
      program.panelists.push(panelist);
      await this.programsRepository.save(program);
    }

    // Propagate to linked programs
    if (program.link_group_id) {
      const linked = await this.programsRepository.find({
        where: { link_group_id: program.link_group_id },
        relations: ['panelists'],
      });
      const others = linked.filter((p) => p.id !== programId);
      const othersToUpdate: Program[] = [];
      for (const other of others) {
        if (!other.panelists) other.panelists = [];
        if (!other.panelists.some((p) => p.id === panelistId)) {
          other.panelists.push(panelist);
          othersToUpdate.push(other);
        }
      }

      if (othersToUpdate.length > 0) {
        // Optimize: Batch save and cache clear to eliminate N+1 overhead
        await this.programsRepository.save(othersToUpdate);
        await this.redisService.del(
          othersToUpdate.map((p) => `programs:${p.id}`),
        );
      }
    }

    // Clear caches
    await this.redisService.del([
      'schedules:week:complete',
      'programs:all',
      `programs:${programId}`,
    ]);

    // Warm cache asynchronously (non-blocking)
    this.schedulesService.debouncedWarmSchedulesCache();

    // Notify and revalidate
    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'program_panelist_added',
      entity: 'program',
      entityId: programId,
      payload: { panelistId },
      revalidatePaths: ['/', `/programs/${programId}`],
    });
  }

  async removePanelist(programId: number, panelistId: number): Promise<void> {
    const program = await this.findProgramEntity(programId);

    if (program.panelists) {
      program.panelists = program.panelists.filter((p) => p.id !== panelistId);
      await this.programsRepository.save(program);
    }

    // Propagate to linked programs
    if (program.link_group_id) {
      const linked = await this.programsRepository.find({
        where: { link_group_id: program.link_group_id },
        relations: ['panelists'],
      });
      const others = linked.filter((p) => p.id !== programId);
      const othersToUpdate: Program[] = [];
      for (const other of others) {
        if (other.panelists) {
          const initialLength = other.panelists.length;
          other.panelists = other.panelists.filter((p) => p.id !== panelistId);
          if (other.panelists.length !== initialLength) {
            othersToUpdate.push(other);
          }
        }
      }

      if (othersToUpdate.length > 0) {
        // Optimize: Batch save and cache clear to eliminate N+1 overhead
        await this.programsRepository.save(othersToUpdate);
        await this.redisService.del(
          othersToUpdate.map((p) => `programs:${p.id}`),
        );
      }
    }

    // Clear caches
    await this.redisService.del([
      'schedules:week:complete',
      'programs:all',
      `programs:${programId}`,
    ]);

    // Warm cache asynchronously (non-blocking)
    this.schedulesService.debouncedWarmSchedulesCache();

    // Notify and revalidate
    await this.notifyUtil.notifyAndRevalidate({
      eventType: 'program_panelist_removed',
      entity: 'program',
      entityId: programId,
      payload: { panelistId },
      revalidatePaths: ['/', `/programs/${programId}`],
    });
  }
}
