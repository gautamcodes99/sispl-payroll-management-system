import { BadRequestException, Body, Controller, Get, Header, Param, ParseIntPipe, Post, Query, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator';
import { Roles } from '../../../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../../auth/authenticated-user.type';
import { FormIxQueryDto } from './form-ix-query.dto';
import { IxMultipartDto, IX_FILE_LIMIT } from './form-ix-storage.dto';
import type { IxOriginalFile } from './form-ix-storage.dto';
import { FormIxStorageService } from './form-ix-storage.service';

function validId(id:number){if(id<1||id>2147483647)throw new BadRequestException('Invalid timesheet ID.');return id;}
@Controller('statutory-forms/form-ix/timesheets')
@Roles(UserRole.SUPER_ADMIN,UserRole.ADMIN_HR)
export class FormIxStorageController {
  constructor(private readonly service:FormIxStorageService){}
  @Get()
  @Header('Cache-Control','private, no-store')
  async list(@Query() query:FormIxQueryDto){return {success:true,data:await this.service.list(query)};}
  @Post()
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:IX_FILE_LIMIT,files:1,fields:1,fieldSize:16*1024*1024,parts:3}}))
  async save(@Query() query:FormIxQueryDto,@Body() body:IxMultipartDto,@UploadedFile() file:IxOriginalFile,@CurrentUser() user:AuthenticatedUser){
    return {success:true,data:await this.service.save(query,body.data,file,user.id)};
  }
  @Get(':id/report')
  @Header('Cache-Control','private, no-store')
  async report(@Query() query:FormIxQueryDto,@Param('id',ParseIntPipe) id:number){return {success:true,data:await this.service.report(query,validId(id))};}
  @Get(':id/original')
  @Header('Cache-Control','private, no-store')
  @Header('X-Content-Type-Options','nosniff')
  async original(@Query() query:FormIxQueryDto,@Param('id',ParseIntPipe) id:number){
    const saved=await this.service.original(query,validId(id));
    const bytes=Buffer.from(saved.originalBytes);
    const ext=/\.xlsx$/i.test(saved.originalName)?'xlsx':'xls';
    return new StreamableFile(bytes,{type:'application/octet-stream',length:bytes.length,disposition:'attachment; filename="form-ix-'+id+'.'+ext+'"'});
  }
}
