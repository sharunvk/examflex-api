import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { PaperLifecycleService } from './paper-lifecycle.service';
import { UpdatePaperTitleDto } from './dto/update-paper-title.dto';

@ApiTags('Admin published tests')
@ApiBearerAuth()
@Controller('admin/papers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class PaperLifecycleController {
  constructor(private readonly lifecycle: PaperLifecycleService) {}

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a published test of any type' })
  async archive(
    @Param('id') id: string,
    @GetUser() user: UserResponseDto,
  ): Promise<{ message: string }> {
    await this.lifecycle.archive(id, user.id);
    return { message: 'Test archived successfully' };
  }

  @Post(':id/unarchive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore an archived test' })
  async unarchive(
    @Param('id') id: string,
    @GetUser() user: UserResponseDto,
  ): Promise<{ message: string }> {
    await this.lifecycle.unarchive(id, user.id);
    return { message: 'Test unarchived successfully' };
  }

  @Patch(':id/title')
  @ApiOperation({ summary: 'Rename a published test' })
  async rename(
    @Param('id') id: string,
    @Body() dto: UpdatePaperTitleDto,
    @GetUser() user: UserResponseDto,
  ): Promise<{ message: string }> {
    await this.lifecycle.rename(id, dto.title, user.id);
    return { message: 'Title updated successfully' };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft delete a test that has no attempts' })
  @ApiConflictResponse({ description: 'PAPER_HAS_ATTEMPTS' })
  async remove(
    @Param('id') id: string,
    @GetUser() user: UserResponseDto,
  ): Promise<{ message: string }> {
    await this.lifecycle.softDelete(id, user.id);
    return { message: 'Test deleted successfully' };
  }
}
