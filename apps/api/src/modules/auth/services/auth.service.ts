import { JwtPayload, sign, verify } from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ApiEnvSchemaType,
  AuthResponseDto,
  CreateAccountDto,
  FirebaseLoginDto,
  LoginDto,
} from '@openathlete/shared';

import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import { AuthUser } from '../decorators/user.decorator';
import { FirebaseAuthService } from './firebase-auth.service';
import { UserService } from './user.service';

function deriveNames(params: { name?: string; email: string }): {
  firstName: string;
  lastName: string;
} {
  const safeName = (params.name || '').trim();
  if (safeName) {
    const parts = safeName.split(/\s+/g).filter(Boolean);
    if (parts.length === 1) {
      return { firstName: parts[0]!, lastName: '' };
    }
    return {
      firstName: parts[0]!,
      lastName: parts.slice(1).join(' '),
    };
  }

  const emailLocalPart = params.email.split('@')[0] || 'Athlete';
  return { firstName: emailLocalPart, lastName: '' };
}

/**
 * Whether a session token predates the last password reset: whoever holds
 * it signs in again. Token times are in whole seconds.
 */
export function isRevokedByPasswordReset(
  issuedAt: number | undefined,
  passwordChangedAt: Date | null,
): boolean {
  if (!passwordChangedAt) return false;
  return (issuedAt ?? 0) < Math.floor(passwordChangedAt.getTime() / 1000);
}

/** Who a sign-in provider says the user is */
export type ProviderIdentity = {
  email: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  invitationToken?: string;
  coachInvitationToken?: string;
  clubJoinToken?: string;
  language?: CreateAccountDto['language'];
  unitSystem?: CreateAccountDto['unitSystem'];
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private userService: UserService,
    private readonly configService: ConfigService<ApiEnvSchemaType, true>,
    private readonly firebaseAuthService: FirebaseAuthService,
  ) {}

  /**
   * An account the administrator locked signs in nowhere: said plainly, as
   * the password was right.
   */
  private assertActive(user: { disabledAt?: Date | null }) {
    if (user.disabledAt) throw new ForbiddenException('ACCOUNT_DISABLED');
  }

  /** When the account was last used, for the administrator's overview */
  private seen(userId: number) {
    // Not worth failing a sign-in over
    void this.prisma.user
      .update({ where: { userId }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
  }

  private createToken(
    userId: number,
    email: string,
    isRefresh: boolean,
  ): string {
    return sign(
      { userId: userId, email },
      this.configService.getOrThrow('JWT_SECRET_KEY'),
      {
        expiresIn: isRefresh ? '30d' : '1h',
      },
    );
  }

  async login(credentials: LoginDto): Promise<AuthResponseDto> {
    const { email, password } = credentials;
    const user = await this.prisma.user.findFirst({
      where: {
        email: email.toLowerCase(),
      },
      select: {
        userId: true,
        password: true,
        email: true,
        disabledAt: true,
      },
    });
    if (!user?.password) throw new UnauthorizedException();

    await this.userService.comparePasswords(
      {
        pass_hash: user.password,
        pass_string: password,
      },
      { email },
    );
    this.assertActive(user);
    this.seen(user.userId);

    return {
      accessToken: this.createToken(user.userId, user.email, false),
      refreshToken: this.createToken(user.userId, user.email, true),
    };
  }

  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    let payload: JwtPayload & Partial<{ userId: number }>;
    try {
      payload = verify(
        refreshToken,
        this.configService.getOrThrow('JWT_SECRET_KEY'),
      ) as JwtPayload & Partial<{ userId: number }>;
    } catch {
      // Expired or forged: a 401 signs the app out, a 500 would keep it waiting
      throw new UnauthorizedException();
    }
    if (!payload.userId) throw new UnauthorizedException();
    const user = await this.prisma.user.findFirst({
      where: {
        userId: payload.userId,
      },
      select: {
        userId: true,
        email: true,
        disabledAt: true,
        passwordChangedAt: true,
      },
    });
    // A locked account's session ends: the app signs out
    if (
      !user ||
      user.disabledAt ||
      isRevokedByPasswordReset(payload.iat, user.passwordChangedAt)
    )
      throw new UnauthorizedException();
    this.seen(user.userId);

    return {
      accessToken: this.createToken(user.userId, user.email, false),
      refreshToken: this.createToken(user.userId, user.email, true),
    };
  }

  async loginWithFirebase(body: FirebaseLoginDto): Promise<AuthResponseDto> {
    const verified = await this.firebaseAuthService.verifyIdToken(body.idToken);
    const user = await this.providerAccount({
      email: verified.email,
      name: verified.name,
      invitationToken: body.invitationToken,
      coachInvitationToken: body.coachInvitationToken,
      clubJoinToken: body.clubJoinToken,
      language: body.language,
      unitSystem: body.unitSystem,
    });
    return this.sessionFor(user);
  }

  /**
   * The account of an address a provider vouched for (Google,
   * Apple, an OpenID Connect provider), creating it on first sign-in within
   * the instance's sign-up mode, unless autoProvision (OIDC_AUTO_PROVISION).
   */
  async providerAccount(
    identity: ProviderIdentity,
    { autoProvision = false }: { autoProvision?: boolean } = {},
  ): Promise<{ userId: number; email: string }> {
    const email = identity.email.toLowerCase();

    let user: {
      userId: number;
      email: string;
      disabledAt?: Date | null;
    } | null = await this.prisma.user.findFirst({
      where: { email },
      select: { userId: true, email: true, disabledAt: true },
    });

    if (!user) {
      const derived = deriveNames({ name: identity.name, email });
      const firstName = identity.firstName?.trim() || derived.firstName;
      const lastName = identity.lastName?.trim() || derived.lastName;

      // Create a strong random password (OAuth users won't use it directly).
      const randomPassword = randomUUID();
      try {
        const created = await this.userService.createAccount(
          {
            email,
            password: randomPassword,
            firstName,
            lastName,
            invitationToken: identity.invitationToken,
            coachInvitationToken: identity.coachInvitationToken,
            clubJoinToken: identity.clubJoinToken,
            language: identity.language,
            unitSystem: identity.unitSystem,
          },
          { emailFromProvider: true, autoProvision },
        );
        user = { userId: created.userId, email };
      } catch (error) {
        // A concurrent sign-in for the same account created it first
        if (!(error instanceof ConflictException)) throw error;
        user = await this.prisma.user.findFirst({
          where: { email },
          select: { userId: true, email: true },
        });
        if (!user) throw error;
      }
    }
    this.assertActive(user);
    this.seen(user.userId);

    return { userId: user.userId, email: user.email };
  }

  /** The web app's session tokens for a user */
  sessionFor(user: { userId: number; email: string }): AuthResponseDto {
    return {
      accessToken: this.createToken(user.userId, user.email, false),
      refreshToken: this.createToken(user.userId, user.email, true),
    };
  }

  async validateUser(payload: JwtPayload): Promise<AuthUser> {
    if (!payload.userId) {
      throw new UnauthorizedException();
    }
    if (!payload.email) {
      throw new UnauthorizedException();
    }
    try {
      const found = await this.prisma.user.findUnique({
        where: {
          email: payload.email,
        },
        select: {
          userId: true,
          email: true,
          disabledAt: true,
          passwordChangedAt: true,
          athlete: {
            select: {
              athleteId: true,
            },
          },
          coachAthletes: {
            select: {
              athleteId: true,
            },
          },
          clubMemberships: { select: { clubId: true, role: true } },
        },
      });

      // A token outliving its account (deleted, email changed) or its
      // password: the client signs in again, nothing is broken
      if (
        !found ||
        found.userId !== payload.userId ||
        isRevokedByPasswordReset(payload.iat, found.passwordChangedAt)
      ) {
        throw new UnauthorizedException();
      }
      // Locked by the administrator: the token it still holds opens nothing
      if (found.disabledAt) throw new UnauthorizedException();
      const user = found;

      return {
        userId: user.userId,
        email: user.email,
        athlete: user.athlete ? { athleteId: user.athlete.athleteId } : null,
        coachAthletes:
          user.coachAthletes?.map((ca) => ({ athleteId: ca.athleteId })) || [],
        clubMemberships: user.clubMemberships,
      };
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) {
        this.logger.error('Error in validateUser', error);
      }
      throw error;
    }
  }
}
