import { PrismaService } from './prisma.service';

// EN-199: the connection closes in the last shutdown phase, after every
// module's onModuleDestroy (the password reset drain runs there) and after
// the HTTP server has closed, so no shutdown work depends on Prisma
// reconnecting.
describe('PrismaService shutdown', () => {
  it('disconnects on application shutdown', async () => {
    const prisma = new PrismaService();
    const disconnect = jest
      .spyOn(prisma, '$disconnect')
      .mockResolvedValue(undefined);

    await prisma.onApplicationShutdown();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('does not disconnect when the modules are destroyed', () => {
    const prisma = new PrismaService() as PrismaService & {
      onModuleDestroy?: unknown;
    };

    expect(prisma.onModuleDestroy).toBeUndefined();
  });
});
