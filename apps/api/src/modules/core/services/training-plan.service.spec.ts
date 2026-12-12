import {
  CYCLE_PHASE,
  SEOPlanData,
  SPORT_TYPE,
  WORKOUT_DURATION_TYPE,
  WORKOUT_STEP_TYPE,
  WORKOUT_TARGET_TYPE,
} from '@openathlete/shared';

import { AuthUser } from '../../auth/decorators/user.decorator';
import { PrismaService } from '../../prisma/services/prisma.service';
import { TrainingPlanLibraryService } from './training-plan-library.service';
import { TrainingPlanService } from './training-plan.service';

// The plan library reaches the FIT SDK, an ES module Jest does not load
jest.mock('@garmin/fitsdk', () => ({}));

const ATHLETE = 7;

const powerSession = {
  dayOfWeek: 2,
  name: 'Sweet spot',
  sport: SPORT_TYPE.CYCLING,
  description: '',
  workout: {
    steps: [
      {
        stepType: WORKOUT_STEP_TYPE.STEADY,
        durationType: WORKOUT_DURATION_TYPE.TIME,
        durationValue: 1200,
        targets: [
          {
            targetType: WORKOUT_TARGET_TYPE.POWER,
            targetValue: 0.9,
            metricType: 'FTP_CYCLING',
          },
        ],
      },
    ],
  },
};

const plan = (duration: number): SEOPlanData => ({
  plan: {
    name: 'Base',
    description: '',
    goal: 'Ride',
    sportType: SPORT_TYPE.CYCLING,
    distance: 100000,
    duration,
  },
  cycles: [
    {
      name: 'Base',
      description: '',
      phase: CYCLE_PHASE.BASE,
      weeks: [
        { weekNumber: 1, sessions: [] },
        { weekNumber: 2, sessions: [powerSession] },
      ],
    },
  ],
});

// On this instance a website plan goes through the plan library, which
// resolves each workout's targets for the importer's own athlete
const fakePrisma = () => ({
  athlete: {
    findUniqueOrThrow: jest.fn(async () => ({
      user: { timeZone: 'Europe/Berlin' },
    })),
  },
  trainingPlan: { findUnique: jest.fn(async () => ({ trainingPlanId: 1 })) },
});
const fakeLibrary = () => ({
  applyWebsitePlan: jest.fn(async () => ({ trainingPlanId: 1 })),
});

const user = { userId: 3, athlete: { athleteId: ATHLETE } } as AuthUser;

describe('TrainingPlanService.importSeoPlan', () => {
  it("places the plan on the importer's own calendar, on their local day", async () => {
    const prisma = fakePrisma();
    const library = fakeLibrary();
    const service = new TrainingPlanService(
      prisma as unknown as PrismaService,
      library as unknown as TrainingPlanLibraryService,
    );

    // The app sends the chosen day's local midnight as an instant
    await service.importSeoPlan(user, plan(2), '2026-12-06T23:00:00.000Z');

    expect(library.applyWebsitePlan).toHaveBeenCalledWith(
      user,
      plan(2),
      '2026-12-07',
      ATHLETE,
    );
  });

  it("places it on a coached athlete's calendar when the caller names them", async () => {
    const prisma = fakePrisma();
    const library = fakeLibrary();
    const service = new TrainingPlanService(
      prisma as unknown as PrismaService,
      library as unknown as TrainingPlanLibraryService,
    );
    const coach = { userId: 4 } as AuthUser;

    await service.importSeoPlan(coach, plan(2), '2026-12-07', ATHLETE + 1);

    expect(prisma.athlete.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { athleteId: ATHLETE + 1 } }),
    );
    expect(library.applyWebsitePlan).toHaveBeenCalledWith(
      coach,
      plan(2),
      '2026-12-07',
      ATHLETE + 1,
    );
  });

  it('needs an athlete to import for', async () => {
    const service = new TrainingPlanService(
      fakePrisma() as unknown as PrismaService,
      fakeLibrary() as unknown as TrainingPlanLibraryService,
    );
    await expect(
      service.importSeoPlan({ userId: 3 } as AuthUser, plan(1), '2026-12-07'),
    ).rejects.toThrow('Athlete ID is required');
  });
});
