import { CLOUD_OIDC_PROVIDER } from '#cloud/contract/account'
import type { CloudServerConfig } from '#cloud/server/config'
import type { BetterAuthPlugin } from 'better-auth'
import { genericOAuth, type GenericOAuthConfig } from 'better-auth/plugins'

/**
 * The deployment's own OpenID Connect provider (`[authentication.providers.oidc]`), such as
 * Keycloak: one per server, registered through Better Auth's Generic OAuth plugin beside the
 * built-in social providers, and shown as one of them.
 */

/** The error code a sign-in refused for want of the required group comes back with. */
export const OIDC_GROUP_REQUIRED = 'group_required'

/** Whether the deployment names a provider; the config requires its three fields together. */
export function oidcConfigured(config: CloudServerConfig): boolean {
  return Boolean(config.oidcIssuer && config.oidcClientId && config.oidcClientSecret)
}

/**
 * The provider for the Generic OAuth plugin, or undefined. Its endpoints come from the issuer's
 * discovery document, and its ID tokens are verified against the issuer's keys before anything in
 * them is trusted. Signing out of the server leaves the issuer's session alone, as the other
 * providers do.
 */
export function oidcProvider(config: CloudServerConfig): GenericOAuthConfig | undefined {
  if (!config.oidcIssuer || !config.oidcClientId || !config.oidcClientSecret) return undefined
  return {
    providerId: CLOUD_OIDC_PROVIDER,
    name: config.oidcName ?? 'SSO',
    discoveryUrl: `${config.oidcIssuer.replace(/\/$/, '')}/.well-known/openid-configuration`,
    requireIdTokenVerification: true,
    clientId: config.oidcClientId,
    clientSecret: config.oidcClientSecret,
    scopes: config.oidcScopes,
    disableProviderLogout: true,
    // The issuer owns the person's name: a change there shows here at the next sign-in.
    overrideUserInfo: true
  }
}

/** The plugin carrying the provider, or nothing where the deployment names none. */
export function oidcPlugins(config: CloudServerConfig): BetterAuthPlugin[] {
  const provider = oidcProvider(config)
  return provider ? [genericOAuth({ config: [provider] })] : []
}

/**
 * Whether the provider's profile admits the person: with a required group, its groups claim must
 * list it. The issuer may already refuse people outside the group; this repeats the check on what
 * it signed, at every sign-in, so a removal takes effect the next time the person signs in.
 */
export function oidcProfileAdmitted(
  config: CloudServerConfig,
  profile: Record<string, unknown> | undefined
): boolean {
  if (!config.oidcRequiredGroup) return true
  const groups = profile?.[config.oidcGroupsClaim]
  if (typeof groups === 'string') return groups === config.oidcRequiredGroup
  return Array.isArray(groups) && groups.includes(config.oidcRequiredGroup)
}
