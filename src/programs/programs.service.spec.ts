import { Test, TestingModule } from '@nestjs/testing';
import { ProgramsService } from './programs.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Program } from './programs.entity';
import { Panelist } from '../panelists/panelists.entity';
import { In, Not, Repository } from 'typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { CreateProgramDto } from './dto/create-program.dto';
import { Channel } from '../channels/channels.entity';
import { Schedule } from '../schedules/schedules.entity';
import { RedisService } from '../redis/redis.service';
import { SchedulesService } from '../schedules/schedules.service';
import { WeeklyOverridesService } from '../schedules/weekly-overrides.service';
import { NotifyAndRevalidateUtil } from '../utils/notify-and-revalidate.util';
import { ProgramVisibilityBatch } from './program-visibility-batch.entity';
import { ProgramVisibilityBatchItem } from './program-visibility-batch-item.entity';

describe('ProgramsService', () => {
  let service: ProgramsService;
  let programRepository: Partial<Repository<Program>>;
  let panelistRepository: Partial<Repository<Panelist>>;
  let channelRepository: Partial<Repository<Channel>>;
  let weeklyOverridesService: { deleteOverridesForProgram: jest.Mock };
  let mockQueryBuilder: any;
  let notifyUtil: NotifyAndRevalidateUtil;

  const mockChannel = {
    id: 1,
    name: 'Luzu TV',
    description: 'Canal de streaming',
    logo_url: 'https://logo.com/luzu.png',
    handle: 'luzu',
    programs: [],
    youtube_channel_id: 'test-channel-id',
    is_visible: true,
  };

  const _mockProgram = {
    id: 1,
    name: 'Test Program',
    description: 'Test Description',
    channel_id: 1,
    panelists: [],
    logo_url: null,
    youtube_url: 'https://youtube.com/test',
    is_live: false,
    stream_url: null,
  };

  const mockProgramWithChannel = {
    id: 1,
    name: 'Test Program',
    description: 'Test Description',
    channel: {
      id: 1,
      name: 'Luzu TV',
      description: 'Canal de streaming',
      logo_url: 'https://logo.com/luzu.png',
      handle: 'luzu',
      programs: [],
      youtube_channel_id: 'test-channel-id',
      is_visible: true,
    },
    panelists: [],
    logo_url: null,
    youtube_url: 'https://youtube.com/test',
    is_live: false,
    stream_url: null,
    is_visible: true,
    is_premiere: false,
    style_override: null,
    link_group_id: null,
  };

  const mockProgramResponse = {
    id: 1,
    name: 'Test Program',
    description: 'Test Description',
    panelists: [],
    logo_url: null,
    youtube_url: 'https://youtube.com/test',
    is_live: false,
    stream_url: null,
    is_visible: true,
    is_premiere: false,
    style_override: null,
    link_group_id: null,
    channel_id: 1,
    channel_name: 'Luzu TV',
  };

  beforeEach(async () => {
    let queryId: number | null = null;

    mockQueryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockImplementation((condition, params) => {
        if (params?.id) {
          queryId = params.id;
        }
        return mockQueryBuilder;
      }),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([mockProgramWithChannel]),
      getOne: jest.fn().mockImplementation(() => {
        if (queryId === 999) {
          return Promise.resolve(null);
        }
        return Promise.resolve(mockProgramWithChannel);
      }),
    };

    programRepository = {
      find: jest.fn().mockResolvedValue([mockProgramWithChannel]),
      findOne: jest.fn().mockImplementation(({ where: { id } }) => {
        if (id === 1) {
          return Promise.resolve(mockProgramWithChannel);
        }
        return Promise.resolve(null);
      }),
      create: jest.fn().mockReturnValue(mockProgramWithChannel),
      save: jest.fn().mockResolvedValue(mockProgramWithChannel),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    };

    panelistRepository = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };

    channelRepository = {
      findOne: jest.fn().mockResolvedValue(mockChannel),
    };

    weeklyOverridesService = {
      deleteOverridesForProgram: jest.fn().mockResolvedValue(2),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProgramsService,
        {
          provide: getRepositoryToken(Program),
          useValue: programRepository,
        },
        {
          provide: getRepositoryToken(Panelist),
          useValue: panelistRepository,
        },
        {
          provide: getRepositoryToken(Channel),
          useValue: channelRepository,
        },
        {
          provide: getRepositoryToken(Schedule),
          useValue: {
            find: jest.fn().mockResolvedValue([]),
            findOne: jest.fn().mockResolvedValue(null),
            save: jest.fn(),
            create: jest.fn(),
            delete: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(ProgramVisibilityBatch),
          useValue: { find: jest.fn(), findOne: jest.fn() },
        },
        {
          provide: getRepositoryToken(ProgramVisibilityBatchItem),
          useValue: { find: jest.fn() },
        },
        {
          provide: RedisService,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            del: jest.fn(),
            delByPattern: jest.fn(),
          },
        },
        {
          provide: WeeklyOverridesService,
          useValue: weeklyOverridesService,
        },
        {
          provide: SchedulesService,
          useValue: {
            warmSchedulesCache: jest.fn(),
            debouncedWarmSchedulesCache: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ProgramsService>(ProgramsService);
    notifyUtil = new NotifyAndRevalidateUtil(
      module.get<RedisService>(RedisService),
      'https://frontend.test',
      'testsecret',
    );
    service['notifyUtil'] = notifyUtil;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should return an array of programs', async () => {
    const result = await service.findAll();
    expect(result).toEqual([mockProgramResponse]);
    expect(programRepository.createQueryBuilder).toHaveBeenCalledWith(
      'program',
    );
  });

  it('should return a single program', async () => {
    const result = await service.findOne(1);
    expect(result).toEqual(mockProgramResponse);
    expect(programRepository.createQueryBuilder).toHaveBeenCalledWith(
      'program',
    );
  });

  it('should throw NotFoundException for non-existent program', async () => {
    await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
  });

  it('should create a new program', async () => {
    const createDto: CreateProgramDto = {
      name: 'Test Program',
      description: 'Test Description',
      youtube_url: 'https://youtube.com/test',
      channel_id: 1,
    };

    const spy = jest
      .spyOn(service['notifyUtil'], 'notifyAndRevalidate')
      .mockResolvedValue(undefined as any);
    const result = await service.create(createDto);
    expect(result).toEqual(mockProgramResponse);
    expect(programRepository.create).toHaveBeenCalledWith(createDto);
    expect(programRepository.save).toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
  });

  it('should update an existing program', async () => {
    const updateDto: CreateProgramDto = {
      name: 'Updated Program',
      description: 'Updated Description',
      youtube_url: 'https://youtube.com/updated',
      channel_id: 1,
    };

    const spy = jest
      .spyOn(service['notifyUtil'], 'notifyAndRevalidate')
      .mockResolvedValue(undefined as any);
    const result = await service.update(1, updateDto);
    expect(result).toEqual({
      id: 1,
      name: 'Updated Program',
      description: 'Updated Description',
      panelists: [],
      logo_url: null,
      youtube_url: 'https://youtube.com/updated',
      is_live: false,
      stream_url: null,
      is_visible: true,
      is_premiere: false,
      style_override: null,
      link_group_id: null,
      channel_id: 1,
      channel_name: 'Luzu TV',
    });
    expect(programRepository.createQueryBuilder).toHaveBeenCalledWith(
      'program',
    );
    expect(programRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        name: 'Updated Program',
        description: 'Updated Description',
        youtube_url: 'https://youtube.com/updated',
        channel: mockChannel,
      }),
    );
    expect(spy).toHaveBeenCalled();
  });

  it('should update program channel_id correctly', async () => {
    const newChannel = {
      id: 2,
      name: 'New Channel',
      description: 'New channel description',
      logo_url: 'https://logo.com/new.png',
      handle: 'newchannel',
      programs: [],
      youtube_channel_id: 'new-channel-id',
      is_visible: true,
    };

    (channelRepository.findOne as jest.Mock).mockResolvedValueOnce(newChannel);

    const updateDto = {
      name: 'Updated Program',
      channel_id: 2,
    };

    // Mock the save method to return the updated program
    const updatedProgram = {
      id: 1,
      name: 'Updated Program',
      description: 'Test Description',
      channel: newChannel,
      panelists: [],
      logo_url: null,
      youtube_url: 'https://youtube.com/test',
      is_live: false,
      stream_url: null,
    };
    (programRepository.save as jest.Mock).mockResolvedValueOnce(updatedProgram);

    const spy = jest
      .spyOn(service['notifyUtil'], 'notifyAndRevalidate')
      .mockResolvedValue(undefined as any);
    const result = await service.update(1, updateDto);

    expect(result).toEqual({
      id: 1,
      name: 'Updated Program',
      description: 'Test Description',
      panelists: [],
      logo_url: null,
      youtube_url: 'https://youtube.com/test',
      is_live: false,
      stream_url: null,
      is_visible: undefined,
      is_premiere: undefined,
      style_override: undefined,
      link_group_id: null,
      channel_id: 2,
      channel_name: 'New Channel',
    });

    expect(channelRepository.findOne).toHaveBeenCalledWith({
      where: { id: 2 },
    });
    expect(programRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        name: 'Updated Program',
        channel: newChannel,
      }),
    );
    expect(spy).toHaveBeenCalled();
  });

  it('should throw NotFoundException when updating to non-existent channel', async () => {
    (channelRepository.findOne as jest.Mock).mockResolvedValueOnce(null);

    const updateDto = {
      name: 'Updated Program',
      channel_id: 999,
    };

    await expect(service.update(1, updateDto)).rejects.toThrow(
      NotFoundException,
    );
    expect(channelRepository.findOne).toHaveBeenCalledWith({
      where: { id: 999 },
    });
  });

  it('should remove a program and delete its weekly overrides', async () => {
    // Mock program with schedules
    const programWithSchedules = {
      ...mockProgramWithChannel,
      schedules: [{ id: 10 }, { id: 11 }],
    };
    (programRepository.findOne as jest.Mock).mockResolvedValueOnce(
      programWithSchedules,
    );
    const spy = jest
      .spyOn(service['notifyUtil'], 'notifyAndRevalidate')
      .mockResolvedValue(undefined as any);
    await service.remove(1);
    expect(
      weeklyOverridesService.deleteOverridesForProgram,
    ).toHaveBeenCalledWith(1, [10, 11]);
    expect(programRepository.delete).toHaveBeenCalledWith(1);
    expect(spy).toHaveBeenCalled();
  });

  describe('panelist propagation to linked programs', () => {
    const panelist = { id: 7, name: 'Panelista' };

    const linkedProgram = (id: number, panelists: any[]) => ({
      ...mockProgramWithChannel,
      id,
      link_group_id: 'group-1',
      panelists,
    });

    beforeEach(() => {
      jest
        .spyOn(service['notifyUtil'], 'notifyAndRevalidate')
        .mockResolvedValue(undefined as any);
    });

    it('addPanelist batches the linked saves and cache deletions into one call each', async () => {
      const source = linkedProgram(1, []);
      const other2 = linkedProgram(2, []);
      const other3 = linkedProgram(3, []);
      mockQueryBuilder.getOne.mockResolvedValueOnce(source);
      (panelistRepository.findOne as jest.Mock).mockResolvedValueOnce(panelist);
      (programRepository.find as jest.Mock).mockResolvedValueOnce([
        source,
        other2,
        other3,
      ]);

      await service.addPanelist(1, 7);

      // 1 save for the source program + 1 batched save for the linked ones
      expect(programRepository.save).toHaveBeenCalledTimes(2);
      expect(programRepository.save).toHaveBeenLastCalledWith([other2, other3]);
      expect(other2.panelists).toContain(panelist);
      expect(other3.panelists).toContain(panelist);

      const redis = service['redisService'];
      expect(redis.del).toHaveBeenCalledWith(['programs:2', 'programs:3']);
    });

    it('addPanelist skips linked programs that already have the panelist', async () => {
      const source = linkedProgram(1, []);
      const alreadyHasIt = linkedProgram(2, [panelist]);
      mockQueryBuilder.getOne.mockResolvedValueOnce(source);
      (panelistRepository.findOne as jest.Mock).mockResolvedValueOnce(panelist);
      (programRepository.find as jest.Mock).mockResolvedValueOnce([
        source,
        alreadyHasIt,
      ]);

      await service.addPanelist(1, 7);

      // only the source program is saved; nothing to propagate
      expect(programRepository.save).toHaveBeenCalledTimes(1);
      const redis = service['redisService'];
      expect(redis.del).not.toHaveBeenCalledWith(['programs:2']);
    });

    it('removePanelist only saves and invalidates the linked programs that changed', async () => {
      const source = linkedProgram(1, [panelist]);
      const hadPanelist = linkedProgram(2, [panelist]);
      const untouched = linkedProgram(3, [{ id: 99, name: 'Otro' }]);
      mockQueryBuilder.getOne.mockResolvedValueOnce(source);
      (programRepository.find as jest.Mock).mockResolvedValueOnce([
        source,
        hadPanelist,
        untouched,
      ]);

      await service.removePanelist(1, 7);

      expect(programRepository.save).toHaveBeenCalledTimes(2);
      expect(programRepository.save).toHaveBeenLastCalledWith([hadPanelist]);
      expect(hadPanelist.panelists).toEqual([]);

      const redis = service['redisService'];
      expect(redis.del).toHaveBeenCalledWith(['programs:2']);
      expect(redis.del).not.toHaveBeenCalledWith(['programs:3']);
    });

    it('does not touch linked programs when the program has no link_group_id', async () => {
      mockQueryBuilder.getOne.mockResolvedValueOnce({
        ...mockProgramWithChannel,
        link_group_id: null,
        panelists: [],
      });
      (panelistRepository.findOne as jest.Mock).mockResolvedValueOnce(panelist);

      await service.addPanelist(1, 7);

      expect(programRepository.find).not.toHaveBeenCalled();
      expect(programRepository.save).toHaveBeenCalledTimes(1);
    });
  });
  describe('bulk visibility', () => {
    let redis: RedisService;
    let schedules: SchedulesService;
    let notifySpy: jest.SpyInstance;
    let em: {
      update: jest.Mock;
      create: jest.Mock;
      save: jest.Mock;
      insert: jest.Mock;
      count: jest.Mock;
    };
    let batchRepo: { find: jest.Mock; findOne: jest.Mock };
    let itemRepo: { find: jest.Mock };

    const item = (
      id: number,
      program_id: number,
      channel_id: number | null,
      reverted_at: Date | null = null,
    ) => ({ id, batch_id: 5, program_id, channel_id, reverted_at });

    beforeEach(() => {
      redis = service['redisService'];
      schedules = service['schedulesService'];
      batchRepo = service['visibilityBatchRepository'] as any;
      itemRepo = service['visibilityBatchItemRepository'] as any;
      em = {
        update: jest.fn().mockResolvedValue({ affected: 1 }),
        create: jest.fn((_entity, data) => data),
        save: jest.fn((data) => Promise.resolve({ id: 5, ...data })),
        insert: jest.fn().mockResolvedValue({}),
        count: jest.fn().mockResolvedValue(0),
      };
      (programRepository as any).manager = {
        transaction: jest.fn((cb) => cb(em)),
      };
      channelRepository.find = jest
        .fn()
        .mockResolvedValue([{ id: 1 }, { id: 2 }]);
      notifySpy = jest
        .spyOn(service['notifyUtil'], 'notifyAndRevalidate')
        .mockResolvedValue(undefined as any);
    });

    describe('bulkUpdateVisibility', () => {
      it('hides only the visible programs and records a batch with one item per program and its channel', async () => {
        (programRepository.find as jest.Mock).mockResolvedValue([
          { id: 10, channel: { id: 1 } },
          { id: 11, channel: { id: 2 } },
        ]);

        const result = await service.bulkUpdateVisibility(
          { is_visible: false, channel_ids: [1, 2] },
          42,
        );

        expect(programRepository.find).toHaveBeenCalledWith({
          where: [{ channel: { id: In([1, 2]) }, is_visible: Not(false) }],
          relations: { channel: true },
          select: { id: true, channel: { id: true } },
        });
        expect(em.update).toHaveBeenCalledWith(
          Program,
          { id: In([10, 11]) },
          { is_visible: false },
        );
        expect(em.save).toHaveBeenCalledWith({
          is_visible: false,
          channel_ids: [1, 2],
          program_ids: [10, 11],
          created_by: 42,
        });
        expect(em.insert).toHaveBeenCalledWith(ProgramVisibilityBatchItem, [
          { batch_id: 5, program_id: 10, channel_id: 1 },
          { batch_id: 5, program_id: 11, channel_id: 2 },
        ]);
        expect(result).toEqual({
          batch_id: 5,
          updated: 2,
          program_ids: [10, 11],
        });
      });

      it('invalidates caches, warms and notifies after updating', async () => {
        (programRepository.find as jest.Mock).mockResolvedValue([
          { id: 10, channel: { id: 1 } },
        ]);

        await service.bulkUpdateVisibility({
          is_visible: false,
          channel_ids: [1],
        });

        expect(redis.del).toHaveBeenCalledWith([
          'schedules:week:complete',
          'programs:all',
          'programs:10',
        ]);
        expect(schedules.debouncedWarmSchedulesCache).toHaveBeenCalled();
        expect(notifySpy).toHaveBeenCalledWith(
          expect.objectContaining({
            eventType: 'programs_visibility_updated',
            revalidatePaths: ['/', '/programs/10'],
          }),
        );
      });

      it('accepts program_ids without looking at channels', async () => {
        (programRepository.find as jest.Mock).mockResolvedValue([
          { id: 10, channel: { id: 1 } },
        ]);

        await service.bulkUpdateVisibility({
          is_visible: true,
          program_ids: [10],
        });

        expect(channelRepository.find).not.toHaveBeenCalled();
        expect(programRepository.find).toHaveBeenCalledWith(
          expect.objectContaining({
            where: [{ id: In([10]), is_visible: Not(true) }],
          }),
        );
      });

      it('does not propagate to linked programs', async () => {
        (programRepository.find as jest.Mock).mockResolvedValue([
          { id: 10, channel: { id: 1 } },
        ]);

        await service.bulkUpdateVisibility({
          is_visible: false,
          channel_ids: [1],
        });

        expect(programRepository.find).toHaveBeenCalledTimes(1);
        expect(programRepository.save).not.toHaveBeenCalled();
      });

      it('is a no-op (and records nothing) when nothing needs to change', async () => {
        (programRepository.find as jest.Mock).mockResolvedValue([]);

        const result = await service.bulkUpdateVisibility({
          is_visible: false,
          channel_ids: [1],
        });

        expect(result).toEqual({ batch_id: null, updated: 0, program_ids: [] });
        expect(em.update).not.toHaveBeenCalled();
        expect(em.save).not.toHaveBeenCalled();
        expect(em.insert).not.toHaveBeenCalled();
        expect(redis.del).not.toHaveBeenCalled();
        expect(notifySpy).not.toHaveBeenCalled();
      });

      it('throws NotFoundException if a channel does not exist', async () => {
        await expect(
          service.bulkUpdateVisibility({
            is_visible: false,
            channel_ids: [1, 2, 99],
          }),
        ).rejects.toThrow(NotFoundException);
        expect(em.update).not.toHaveBeenCalled();
      });

      it('throws BadRequestException without channel_ids nor program_ids', async () => {
        await expect(
          service.bulkUpdateVisibility({ is_visible: false }),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('findVisibilityBatches', () => {
      it('summarizes each batch per channel, keeping requested channels that changed nothing', async () => {
        const t1 = new Date('2026-12-21T14:00:00Z');
        const t2 = new Date('2026-12-21T15:00:00Z');
        batchRepo.find.mockResolvedValue([
          {
            id: 5,
            is_visible: false,
            channel_ids: [1, 2, 3],
            program_ids: [10, 11, 20],
            reverted_at: null,
          },
        ]);
        itemRepo.find.mockResolvedValue([
          item(1, 10, 1, t1),
          item(2, 11, 1, t2),
          item(3, 20, 2),
        ]);

        const [summary] = await service.findVisibilityBatches();

        expect(itemRepo.find).toHaveBeenCalledWith({
          where: { batch_id: In([5]) },
        });
        expect(summary.status).toBe('partial');
        expect(summary.channels).toEqual([
          {
            channel_id: 1,
            program_count: 2,
            reverted_count: 2,
            reverted_at: t2,
          },
          {
            channel_id: 2,
            program_count: 1,
            reverted_count: 0,
            reverted_at: null,
          },
          {
            channel_id: 3,
            program_count: 0,
            reverted_count: 0,
            reverted_at: null,
          },
        ]);
      });

      it('marks batches as active or reverted and lists channels only known by items', async () => {
        batchRepo.find.mockResolvedValue([
          {
            id: 5,
            is_visible: false,
            channel_ids: [],
            program_ids: [10],
            reverted_at: null,
          },
          {
            id: 6,
            is_visible: false,
            channel_ids: [1],
            program_ids: [11],
            reverted_at: new Date(),
          },
        ]);
        itemRepo.find.mockResolvedValue([
          item(1, 10, null),
          { ...item(2, 11, 1, new Date()), batch_id: 6 },
        ]);

        const [active, reverted] = await service.findVisibilityBatches();

        expect(active.status).toBe('active');
        expect(active.channels).toEqual([
          {
            channel_id: null,
            program_count: 1,
            reverted_count: 0,
            reverted_at: null,
          },
        ]);
        expect(reverted.status).toBe('reverted');
      });

      it('does not query items when there are no batches', async () => {
        batchRepo.find.mockResolvedValue([]);

        expect(await service.findVisibilityBatches()).toEqual([]);
        expect(itemRepo.find).not.toHaveBeenCalled();
      });
    });

    describe('revertVisibilityBatch', () => {
      const hideBatch = {
        id: 5,
        is_visible: false,
        channel_ids: [1, 2],
        program_ids: [10, 11, 12, 20],
        reverted_at: null,
      };

      it('reverts everything pending, skipping programs re-shown by hand, and marks the batch reverted', async () => {
        batchRepo.findOne.mockResolvedValue(hideBatch);
        itemRepo.find.mockResolvedValue([
          item(1, 10, 1),
          item(2, 11, 1),
          item(3, 12, 1),
          item(4, 20, 2, new Date()), // ya revertido por canal antes
        ]);
        // 12 was shown again by hand in the meantime: it is not touched
        (programRepository.find as jest.Mock).mockResolvedValue([
          { id: 10 },
          { id: 11 },
        ]);

        const result = await service.revertVisibilityBatch(5, undefined, 42);

        expect(itemRepo.find).toHaveBeenCalledWith({ where: { batch_id: 5 } });
        expect(programRepository.find).toHaveBeenCalledWith({
          where: { id: In([10, 11, 12]), is_visible: false },
          select: ['id'],
        });
        expect(em.update).toHaveBeenCalledWith(
          Program,
          { id: In([10, 11]) },
          { is_visible: true },
        );
        expect(em.update).toHaveBeenCalledWith(
          ProgramVisibilityBatchItem,
          { id: In([1, 2, 3]) },
          { reverted_at: expect.any(Date), reverted_by: 42 },
        );
        expect(em.update).toHaveBeenCalledWith(
          ProgramVisibilityBatch,
          { id: 5 },
          { reverted_at: expect.any(Date), reverted_by: 42 },
        );
        expect(redis.del).toHaveBeenCalledWith([
          'schedules:week:complete',
          'programs:all',
          'programs:10',
          'programs:11',
        ]);
        expect(result).toEqual({
          batch_id: 5,
          updated: 2,
          program_ids: [10, 11],
          fully_reverted: true,
        });
      });

      it('reverts only the requested channel and leaves the batch active while others are pending', async () => {
        batchRepo.findOne.mockResolvedValue(hideBatch);
        itemRepo.find.mockResolvedValue([item(1, 10, 1), item(2, 11, 1)]);
        (programRepository.find as jest.Mock).mockResolvedValue([
          { id: 10 },
          { id: 11 },
        ]);
        em.count.mockResolvedValue(1); // queda el canal 2

        const result = await service.revertVisibilityBatch(5, [1], 42);

        expect(itemRepo.find).toHaveBeenCalledWith({
          where: { batch_id: 5, channel_id: In([1]) },
        });
        expect(em.update).toHaveBeenCalledWith(
          ProgramVisibilityBatchItem,
          { id: In([1, 2]) },
          expect.anything(),
        );
        expect(em.update).not.toHaveBeenCalledWith(
          ProgramVisibilityBatch,
          expect.anything(),
          expect.anything(),
        );
        expect(result.fully_reverted).toBe(false);
        expect(result.program_ids).toEqual([10, 11]);
      });

      it('marks the batch reverted when the last pending channel is reverted', async () => {
        batchRepo.findOne.mockResolvedValue(hideBatch);
        itemRepo.find.mockResolvedValue([item(4, 20, 2)]);
        (programRepository.find as jest.Mock).mockResolvedValue([{ id: 20 }]);
        em.count.mockResolvedValue(0);

        const result = await service.revertVisibilityBatch(5, [2]);

        expect(em.update).toHaveBeenCalledWith(
          ProgramVisibilityBatch,
          { id: 5 },
          expect.anything(),
        );
        expect(result.fully_reverted).toBe(true);
      });

      it('throws BadRequestException for a channel the batch did not change', async () => {
        batchRepo.findOne.mockResolvedValue(hideBatch);
        itemRepo.find.mockResolvedValue([item(1, 10, 1)]);

        await expect(service.revertVisibilityBatch(5, [1, 3])).rejects.toThrow(
          BadRequestException,
        );
        expect(em.update).not.toHaveBeenCalled();
      });

      it('throws ConflictException if those channels were already reverted', async () => {
        batchRepo.findOne.mockResolvedValue(hideBatch);
        itemRepo.find.mockResolvedValue([item(1, 10, 1, new Date())]);

        await expect(service.revertVisibilityBatch(5, [1])).rejects.toThrow(
          ConflictException,
        );
        expect(em.update).not.toHaveBeenCalled();
      });

      it('still marks the batch reverted when nothing is left to change', async () => {
        batchRepo.findOne.mockResolvedValue(hideBatch);
        itemRepo.find.mockResolvedValue([item(1, 10, 1)]);
        (programRepository.find as jest.Mock).mockResolvedValue([]);

        const result = await service.revertVisibilityBatch(5);

        expect(em.update).not.toHaveBeenCalledWith(
          Program,
          expect.anything(),
          expect.anything(),
        );
        expect(em.update).toHaveBeenCalledWith(
          ProgramVisibilityBatch,
          { id: 5 },
          expect.anything(),
        );
        expect(notifySpy).not.toHaveBeenCalled();
        expect(result.updated).toBe(0);
      });

      it('throws ConflictException if the batch was already reverted', async () => {
        batchRepo.findOne.mockResolvedValue({
          ...hideBatch,
          reverted_at: new Date(),
        });

        await expect(service.revertVisibilityBatch(5)).rejects.toThrow(
          ConflictException,
        );
        expect(em.update).not.toHaveBeenCalled();
      });

      it('throws NotFoundException for an unknown batch', async () => {
        batchRepo.findOne.mockResolvedValue(null);

        await expect(service.revertVisibilityBatch(999)).rejects.toThrow(
          NotFoundException,
        );
      });
    });
  });
});
