import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Patch,
  Query,
  UseGuards,
  NotFoundException,
  Request,
  UnauthorizedException,
  ParseIntPipe,
} from '@nestjs/common';
import { ProgramsService } from './programs.service';
import { CreateProgramDto } from './dto/create-program.dto';
import { CreateBulkProgramsDto } from './dto/create-bulk-programs.dto';
import { Program } from './programs.entity';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UpdateProgramDto } from './dto/update-program.dto';
import { BulkUpdateProgramVisibilityDto } from './dto/bulk-update-program-visibility.dto';
import { RevertVisibilityBatchDto } from './dto/revert-visibility-batch.dto';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Panelist } from '../panelists/panelists.entity';
import { SubscriptionService } from '../users/subscription.service';

@ApiTags('programs') // Etiqueta para los programas
@Controller('programs')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ProgramsController {
  constructor(
    private readonly programsService: ProgramsService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get all programs' })
  @ApiResponse({ status: 200, description: 'Return all programs.' })
  findAll(): Promise<Program[]> {
    return this.programsService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a program by id' })
  @ApiResponse({ status: 200, description: 'Return the program.' })
  @ApiResponse({ status: 404, description: 'Program not found.' })
  findOne(@Param('id') id: string): Promise<Program> {
    return this.programsService.findOne(Number(id));
  }

  @Get(':id/subscription-status')
  @ApiOperation({ summary: 'Get user subscription status for a program' })
  @ApiResponse({ status: 200, description: 'Return subscription status.' })
  async getSubscriptionStatus(@Request() req: any, @Param('id') id: string) {
    const user = req.user;
    const isSubscribed =
      await this.subscriptionService.isUserSubscribedToProgram(
        user.id,
        Number(id),
      );

    return {
      isSubscribed,
      programId: Number(id),
    };
  }

  @Post(':id/subscribe')
  @ApiOperation({ summary: 'Subscribe to a program' })
  @ApiResponse({
    status: 201,
    description: 'Successfully subscribed to program.',
  })
  async subscribeToProgram(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { endpoint?: string; p256dh?: string; auth?: string },
  ) {
    const user = req.user;
    const { endpoint, p256dh, auth } = body;

    const subscription = await this.subscriptionService.createSubscription(
      user,
      {
        programId: Number(id),
        endpoint: endpoint || '',
        p256dh: p256dh || '',
        auth: auth || '',
      },
    );

    return {
      message: 'Successfully subscribed to program',
      subscription: {
        id: subscription.id,
        programId: Number(id),
        createdAt: subscription.createdAt,
      },
    };
  }

  @Delete(':id/subscribe')
  @ApiOperation({ summary: 'Unsubscribe from a program' })
  @ApiResponse({
    status: 200,
    description: 'Successfully unsubscribed from program.',
  })
  async unsubscribeFromProgram(@Request() req: any, @Param('id') id: string) {
    const user = req.user;

    // Validate user.id
    if (!user || !user.id || isNaN(Number(user.id))) {
      throw new UnauthorizedException('Invalid or missing user ID');
    }
    const userId = Number(user.id);

    // Find the subscription first
    const subscriptions =
      await this.subscriptionService.getUserSubscriptions(userId);
    const subscription = subscriptions.find(
      (sub) => sub.program.id === Number(id),
    );

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    await this.subscriptionService.removeSubscription(userId, subscription.id);

    return {
      message: 'Successfully unsubscribed from program',
    };
  }

  @Get(':id/panelists')
  @ApiOperation({ summary: 'Get panelists of a program' })
  @ApiResponse({ status: 200, description: 'Return the program panelists.' })
  @ApiResponse({ status: 404, description: 'Program not found.' })
  async getProgramPanelists(@Param('id') id: string): Promise<Panelist[]> {
    const program = await this.programsService.findOne(Number(id));
    if (!program) {
      throw new NotFoundException(`Program with ID ${id} not found`);
    }
    return program.panelists;
  }

  @Post(':id/panelists/:panelistId')
  @ApiOperation({ summary: 'Add panelist to a program' })
  @ApiResponse({ status: 200, description: 'Panelist added to program.' })
  @ApiResponse({ status: 404, description: 'Program or panelist not found.' })
  async addPanelist(
    @Param('id') id: string,
    @Param('panelistId') panelistId: string,
  ): Promise<void> {
    await this.programsService.addPanelist(Number(id), Number(panelistId));
  }

  @Delete(':id/panelists/:panelistId')
  @ApiOperation({ summary: 'Remove panelist from a program' })
  @ApiResponse({ status: 200, description: 'Panelist removed from program.' })
  @ApiResponse({ status: 404, description: 'Program or panelist not found.' })
  async removePanelist(
    @Param('id') id: string,
    @Param('panelistId') panelistId: string,
  ): Promise<void> {
    await this.programsService.removePanelist(Number(id), Number(panelistId));
  }

  @Post('bulk')
  @ApiOperation({
    summary: 'Create the same program for multiple channels at once',
  })
  @ApiResponse({
    status: 201,
    description: 'Programs created successfully for all specified channels.',
  })
  createBulk(@Body() dto: CreateBulkProgramsDto): Promise<any[]> {
    return this.programsService.createBulk(dto);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new program' })
  @ApiResponse({
    status: 201,
    description: 'The program has been successfully created.',
  })
  create(@Body() createProgramDto: CreateProgramDto): Promise<Program> {
    return this.programsService.create(createProgramDto);
  }

  // Declarado antes de PATCH :id para que 'visibility' no se tome como un id.
  @Patch('visibility')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: 'Show/hide many programs at once (by channel or by program id)',
    description:
      'Admin only. Does not propagate to linked programs. Only programs that change are touched; the operation is recorded as a batch that can be reverted.',
  })
  @ApiResponse({
    status: 200,
    description: '{ batch_id, updated, program_ids }',
  })
  @ApiResponse({ status: 404, description: 'Some channel was not found.' })
  bulkUpdateVisibility(
    @Request() req: { user?: { id?: number } },
    @Body() dto: BulkUpdateProgramVisibilityDto,
  ) {
    return this.programsService.bulkUpdateVisibility(dto, req.user?.id);
  }

  @Get('visibility/batches')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: 'List the latest bulk visibility operations (admin only)',
  })
  findVisibilityBatches() {
    return this.programsService.findVisibilityBatches();
  }

  @Post('visibility/batches/:batchId/revert')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary:
      'Revert a bulk visibility operation, whole or by channel (admin only)',
    description:
      'Without channel_ids reverts everything still pending in the batch; with channel_ids only those channels. Only programs still as the batch left them are touched.',
  })
  @ApiResponse({
    status: 200,
    description: '{ batch_id, updated, program_ids, fully_reverted }',
  })
  @ApiResponse({
    status: 400,
    description: 'The batch did not change programs of some channel.',
  })
  @ApiResponse({ status: 404, description: 'Batch not found.' })
  @ApiResponse({
    status: 409,
    description: 'Batch (or those channels) already reverted.',
  })
  revertVisibilityBatch(
    @Request() req: { user?: { id?: number } },
    @Param('batchId', ParseIntPipe) batchId: number,
    @Body() dto: RevertVisibilityBatchDto,
  ) {
    return this.programsService.revertVisibilityBatch(
      batchId,
      dto?.channel_ids,
      req.user?.id,
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a program' })
  @ApiResponse({
    status: 200,
    description: 'The program has been successfully updated.',
  })
  @ApiResponse({ status: 404, description: 'Program not found.' })
  update(
    @Param('id') id: string,
    @Body() updateProgramDto: UpdateProgramDto,
  ): Promise<Program> {
    return this.programsService.update(Number(id), updateProgramDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a program' })
  @ApiResponse({
    status: 200,
    description: 'The program has been successfully deleted.',
  })
  @ApiResponse({ status: 404, description: 'Program not found.' })
  remove(
    @Param('id') id: string,
    @Query('deleteLinked') deleteLinked?: string,
  ): Promise<void> {
    return this.programsService.remove(Number(id), deleteLinked === 'true');
  }
}
