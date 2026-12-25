import axios, { AxiosAdapter } from 'axios';

import { ProviderOAuthController } from '../controllers/provider-oauth.controller';
import { StravaProviderService } from './strava.provider.service';

// An ESM package Jest cannot load, reached through the controller's imports
jest.mock('@garmin/fitsdk', () => ({}));

// Neither fits in a JavaScript number: JSON.parse would round both
const ACTIVITY_ID = '9223372036854775807';
const ATHLETE_ID = '9007199254740993';

const activityJson = `{"id":${ACTIVITY_ID},"athlete":{"id":${ATHLETE_ID}},"name":"Morning Run","sport_type":"Run","start_date":"2027-06-02T06:00:00Z","elapsed_time":1800,"moving_time":1800,"distance":5000.5}`;

describe('Strava ids longer than a JavaScript number holds', () => {
  const adapter = axios.defaults.adapter;
  let requested: string[];

  /** Answers as Strava does, in text, so that axios parses it for real */
  function respond(body: (url: string) => string) {
    axios.defaults.adapter = ((config) => {
      requested.push(config.url ?? '');
      return Promise.resolve({
        data: body(config.url ?? ''),
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      });
    }) as AxiosAdapter;
  }

  const account = {
    providerAccountId: 9,
    athleteId: 7,
    status: 'active',
    accessToken: 'token',
    refreshToken: 'refresh',
    expiresAt: null,
    importActivitiesEnabled: true,
    athlete: { athleteId: 7, user: { userId: 1 } },
  };

  function setup() {
    const prisma = {
      athlete: {
        findUnique: jest.fn().mockResolvedValue({ athleteId: 7, user: {} }),
      },
      providerAccount: { findFirst: jest.fn().mockResolvedValue(account) },
      event: { create: jest.fn().mockResolvedValue({ eventId: 3 }) },
      eventActivity: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: { data: object }) => Promise.resolve(data)),
      },
    };
    const queue = { addActivityImportJob: jest.fn() };
    const service = new StravaProviderService(
      prisma as never,
      { get: jest.fn().mockReturnValue('') } as never,
      queue as never,
    );
    return { service, prisma, queue };
  }

  beforeEach(() => {
    requested = [];
  });

  afterEach(() => {
    axios.defaults.adapter = adapter;
  });

  it('imports the activity a webhook announces', async () => {
    const { service, prisma, queue } = setup();
    respond(() => activityJson);
    const controller = Object.create(
      ProviderOAuthController.prototype,
    ) as ProviderOAuthController;
    Object.assign(controller, { stravaProviderService: service });
    const body = `{"object_type":"activity","object_id":${ACTIVITY_ID},"owner_id":${ATHLETE_ID},"aspect_type":"create"}`;

    await controller.stravaWebhookPost(
      { rawBody: Buffer.from(body) } as never,
      JSON.parse(body),
    );

    expect(prisma.providerAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ externalUserId: ATHLETE_ID }),
      }),
    );
    expect(requested).toEqual([
      `https://www.strava.com/api/v3/activities/${ACTIVITY_ID}`,
    ]);
    expect(queue.addActivityImportJob).toHaveBeenCalledWith(
      account,
      expect.objectContaining({ externalId: ACTIVITY_ID }),
      false,
    );
  });

  it('lists and saves the history under the exact ids', async () => {
    const { service, prisma } = setup();
    respond((url) => {
      if (url.includes('/streams')) return '[]';
      return url.includes('page=1&') ? `[${activityJson}]` : '[]';
    });

    const [listed] = await service.importActivities(account as never);
    expect(listed.externalId).toBe(ACTIVITY_ID);

    // The job goes through Redis as JSON before it is saved
    await service.importActivity(
      account as never,
      JSON.parse(JSON.stringify(listed)),
    );
    expect(requested).toContain(
      `https://www.strava.com/api/v3/activities/${ACTIVITY_ID}/streams`,
    );
    expect(prisma.eventActivity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ externalId: ACTIVITY_ID }),
    });
  });

  it('connects the account under the exact athlete id', async () => {
    const { service } = setup();
    respond(() => `{"access_token":"a","athlete":{"id":${ATHLETE_ID}}}`);
    const save = jest
      .spyOn(service as never, 'saveProviderAccount')
      .mockResolvedValue(account as never);

    await service.connect({ userId: 1 } as never, 'code');

    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ externalUserId: ATHLETE_ID }),
    );
  });
});
