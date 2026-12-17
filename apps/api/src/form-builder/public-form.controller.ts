import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { FormBuilderService } from './form-builder.service.js';

@Controller('api/v1/public/forms')
export class PublicFormController {
  constructor(private readonly forms: FormBuilderService) {}

  @Get(':token')
  getForm(@Param('token') token: string) {
    return this.forms.getPublicForm(token);
  }

  @Post(':token/responses')
  submit(@Param('token') token: string, @Body() body: {
    answers: Record<string, unknown>;
    additionalDetails?: Record<string, { otherText?: string; contactValue?: string; consentToContact?: boolean }>;
  }) {
    return this.forms.submitPublicResponse(token, body);
  }
}
