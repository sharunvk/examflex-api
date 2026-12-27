import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PaperLifecycleController } from './paper-lifecycle.controller';
import { PaperLifecycleService } from './paper-lifecycle.service';
import { UpdatePaperTitleDto } from './dto/update-paper-title.dto';
import { UserRole } from '../common/enums/user-role.enum';
import { UserResponseDto } from '../users/dto/user-response.dto';

describe('PaperLifecycleController', () => {
  const lifecycle = {
    archive: jest.fn(),
    unarchive: jest.fn(),
    rename: jest.fn(),
    softDelete: jest.fn(),
  };
  const controller = new PaperLifecycleController(
    lifecycle as unknown as PaperLifecycleService,
  );
  const admin = { id: 'a1', role: UserRole.ADMIN } as UserResponseDto;

  it('is restricted to admins', () => {
    expect(Reflect.getMetadata('roles', PaperLifecycleController)).toEqual([
      UserRole.ADMIN,
    ]);
  });

  it('passes each action and the actor to the service', async () => {
    await controller.archive('t1', admin);
    await controller.unarchive('t1', admin);
    await controller.rename('t1', { title: 'New' }, admin);
    await controller.remove('t1', admin);

    expect(lifecycle.archive).toHaveBeenCalledWith('t1', 'a1');
    expect(lifecycle.unarchive).toHaveBeenCalledWith('t1', 'a1');
    expect(lifecycle.rename).toHaveBeenCalledWith('t1', 'New', 'a1');
    expect(lifecycle.softDelete).toHaveBeenCalledWith('t1', 'a1');
  });

  it.each([
    ['  Trimmed  ', 0],
    ['   ', 1],
    ['x'.repeat(201), 1],
    [5, 1],
  ])('validates title %p', async (title, errors) => {
    const dto = plainToInstance(UpdatePaperTitleDto, { title });
    await expect(validate(dto)).resolves.toHaveLength(errors);
  });
});
