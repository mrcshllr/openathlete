import type { PrismaService } from '../../prisma/services/prisma.service';

/** A FIT file starts with its header size, then ".FIT" at bytes 8 to 11 */
export function isFitFile(content: Buffer): boolean {
  return content.length >= 12 && content.toString('ascii', 8, 12) === '.FIT';
}

/**
 * Keeps the device file an activity was imported from. Imported again, the
 * activity keeps one file: the newest. Anything that is not a FIT file (an
 * error page a provider answered with) is left out.
 */
export async function saveActivityOriginalFile(
  prisma: Pick<PrismaService, 'eventActivityFile'>,
  eventActivityId: number,
  content: Buffer,
): Promise<boolean> {
  if (!isFitFile(content)) return false;
  const file = {
    fileType: 'FIT',
    size: content.length,
    // A copy on its own memory, as Prisma types its bytes
    content: new Uint8Array(content),
  };
  await prisma.eventActivityFile.upsert({
    where: { eventActivityId },
    create: { eventActivityId, ...file },
    update: file,
  });
  return true;
}
