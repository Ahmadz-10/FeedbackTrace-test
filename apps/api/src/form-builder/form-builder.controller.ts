import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { StaffGuard } from '../auth/staff.guard.js';
import { FormBuilderService } from './form-builder.service.js';

type AuthenticatedRequest = Request & { user: { id: number } };

@Controller('api/v1/forms')
@UseGuards(JwtAuthGuard, StaffGuard)
export class FormBuilderController {
  constructor(private readonly forms: FormBuilderService) {}

  @Get()
  list() { return this.forms.listForms(); }

  @Post('generate')
  generateInitial(@Body() body: Record<string, unknown>, @Req() request: AuthenticatedRequest) {
    return this.forms.generateInitial(body, request.user);
  }

  @Post('follow-ups/generate')
  generateFollowUps(@Body() body: Record<string, unknown>, @Req() request: AuthenticatedRequest) {
    return this.forms.generateFollowUps(body, request.user);
  }

  @Get(':formId')
  get(@Param('formId') formId: string) { return this.forms.getForm(formId); }

  @Delete(':formId')
  delete(@Param('formId') formId: string) { return this.forms.deleteForm(formId); }

  @Patch(':formId/versions/:versionId')
  edit(
    @Param('formId') formId: string,
    @Param('versionId') versionId: string,
    @Body() body: { payload: unknown },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.editForm(formId, versionId, body.payload, request.user);
  }

  @Post(':formId/approve')
  approve(@Param('formId') formId: string, @Body() body: { versionId: string }, @Req() request: AuthenticatedRequest) {
    return this.forms.approveForm(formId, body.versionId, request.user);
  }

  @Post(':formId/reject')
  reject(@Param('formId') formId: string, @Body() body: { versionId: string; note?: string }, @Req() request: AuthenticatedRequest) {
    return this.forms.rejectForm(formId, body.versionId, body.note, request.user);
  }

  @Post(':formId/publish')
  publish(@Param('formId') formId: string, @Body() body: { versionId: string }, @Req() request: AuthenticatedRequest) {
    return this.forms.publishForm(formId, body.versionId, request.user);
  }

  @Post(':formId/archive')
  archive(@Param('formId') formId: string, @Req() request: AuthenticatedRequest) { return this.forms.archiveForm(formId, request.user); }

  @Post(':formId/distributions')
  createDistribution(@Param('formId') formId: string, @Body() body: { targetGroup?: any; expiresInDays?: number }, @Req() request: AuthenticatedRequest) {
    return this.forms.createDistribution(formId, body, request.user);
  }

  @Post(':formId/distributions/:distributionId/close')
  closeDistribution(@Param('formId') formId: string, @Param('distributionId') distributionId: string) {
    return this.forms.closeDistribution(formId, distributionId);
  }
}
