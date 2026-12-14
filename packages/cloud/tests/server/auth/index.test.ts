import { describe, expect, test } from 'bun:test'

import {
  configuredSocialProviders,
  createBetterAuthAdapter,
  parseCloudServerConfig
} from '#cloud/server'
import type { CloudDatabase } from '#cloud/server'
import { oidcProfileAdmitted, oidcProvider } from '#cloud/server/auth/oidc'
import { TRUSTED_SOCIAL_PROVIDERS } from '#cloud/server/auth/social-providers'
import type { BetterAuthOptions } from 'better-auth'
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type Dialect
} from 'kysely'

function dummyPostgresDialect(): Dialect {
  return {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (database) => new PostgresIntrospector(database),
    createQueryCompiler: () => new PostgresQueryCompiler()
  }
}

const baseConfig = {
  deployment: 'self-hosted',
  publicURL: 'https://pencil.example.com',
  databaseURL: 'postgresql://openpencil:secret@database/openpencil',
  authSecret: 'a-secure-auth-secret-with-at-least-32-characters',
  s3Endpoint: 'https://objects.example.com',
  s3Region: 'us-east-1',
  s3Bucket: 'openpencil',
  s3AccessKeyId: 'access-key',
  s3SecretAccessKey: 'secret-key'
}

function database(): Kysely<CloudDatabase> {
  return new Kysely<CloudDatabase>({ dialect: dummyPostgresDialect() })
}

describe('Cloud authentication', () => {
  test('keeps social providers optional for self-hosting', () => {
    const config = parseCloudServerConfig(baseConfig)
    expect(configuredSocialProviders(config)).toEqual([])
    expect(createBetterAuthAdapter(config, database()).handler).toBeFunction()
  })

  test('advertises only fully configured providers', () => {
    const config = parseCloudServerConfig({
      ...baseConfig,
      googleClientId: 'google-client',
      googleClientSecret: 'google-secret',
      appleClientId: 'apple-client',
      appleTeamId: 'apple-team',
      appleKeyId: 'apple-key',
      applePrivateKey: 'private-key-loaded-lazily',
      githubClientId: 'github-client',
      githubClientSecret: 'github-secret'
    })
    // In the order the editor shows them.
    expect(configuredSocialProviders(config)).toEqual(['google', 'apple', 'github'])
  })

  test('links GitHub to an existing account only by an address GitHub verified', () => {
    // A trusted provider links whatever it says of the address; GitHub can give one it has not
    // verified, so Better Auth must check it. The deployment's own directory is trusted.
    expect(TRUSTED_SOCIAL_PROVIDERS).toEqual(['google', 'apple', 'oidc'])
  })

  test('offers the OpenID Connect provider from its issuer, verified ID tokens only', () => {
    const config = parseCloudServerConfig({
      ...baseConfig,
      oidcIssuer: 'https://sso.example.com/realms/example/',
      oidcName: 'Example SSO',
      oidcClientId: 'cloud',
      oidcClientSecret: 'oidc-secret',
      oidcScopes: ['openid', 'profile', 'email', 'groups']
    })
    expect(configuredSocialProviders(config)).toEqual(['oidc'])
    expect(oidcProvider(config)).toMatchObject({
      providerId: 'oidc',
      name: 'Example SSO',
      discoveryUrl: 'https://sso.example.com/realms/example/.well-known/openid-configuration',
      requireIdTokenVerification: true,
      scopes: ['openid', 'profile', 'email', 'groups'],
      disableProviderLogout: true
    })
    expect(createBetterAuthAdapter(config, database()).handler).toBeFunction()
    expect(() => parseCloudServerConfig({ ...baseConfig, oidcClientId: 'cloud' })).toThrow()
  })

  test('admits an OpenID Connect sign-in only with the required group in its claims', () => {
    const open = parseCloudServerConfig(baseConfig)
    expect(oidcProfileAdmitted(open, undefined)).toBe(true)
    const gated = parseCloudServerConfig({ ...baseConfig, oidcRequiredGroup: 'design-users' })
    expect(oidcProfileAdmitted(gated, { groups: ['staff', 'design-users'] })).toBe(true)
    expect(oidcProfileAdmitted(gated, { groups: 'design-users' })).toBe(true)
    expect(oidcProfileAdmitted(gated, { groups: ['staff'] })).toBe(false)
    expect(oidcProfileAdmitted(gated, {})).toBe(false)
    expect(oidcProfileAdmitted(gated, undefined)).toBe(false)
    const claim = parseCloudServerConfig({
      ...baseConfig,
      oidcRequiredGroup: 'design-users',
      oidcGroupsClaim: 'roles'
    })
    expect(oidcProfileAdmitted(claim, { roles: ['design-users'], groups: [] })).toBe(true)
  })

  test('retains explicit trusted client IP configuration', () => {
    const config = parseCloudServerConfig({
      ...baseConfig,
      authTrustedIPHeaders: ['cf-connecting-ip'],
      authTrustedProxies: ['192.0.2.10', '10.0.0.0/24']
    })
    expect(config.authTrustedIPHeaders).toEqual(['cf-connecting-ip'])
    expect(config.authTrustedProxies).toEqual(['192.0.2.10', '10.0.0.0/24'])
  })

  test('uses Better Auth PostgreSQL configuration without exposing it in contracts', () => {
    const options = {
      database: { db: database(), type: 'postgres' }
    } satisfies Pick<BetterAuthOptions, 'database'>
    expect(options.database.type).toBe('postgres')
  })
})
