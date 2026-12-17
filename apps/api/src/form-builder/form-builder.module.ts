import { Module } from '@nestjs/common';
import { SharedModule } from '../shared/shared.module.js';
import { FormBuilderController } from './form-builder.controller.js';
import { PublicFormController } from './public-form.controller.js';
import { FormBuilderService } from './form-builder.service.js';

@Module({
  imports: [SharedModule],
  controllers: [FormBuilderController, PublicFormController],
  providers: [FormBuilderService],
  exports: [FormBuilderService],
})
export class FormBuilderModule {}
