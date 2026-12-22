import { TEMPLATE_TYPES } from '@/lib/stripe/catalog';
import { getGrantedTemplateTypes, type AnyRow } from './client-dashboard';

export function manualGrants(account: AnyRow | null | undefined) {
  const level = account?.service_level;
  return {
    hasTemplateBundleGrant: Boolean(account?.access_templates) || level === 'templates',
    hasPackagingGrant: Boolean(account?.access_packaging) || level === 'packaging',
    hasBrokeringGrant: level === 'brokering',
    hasComprehensiveGrant: Boolean(account?.access_comprehensive) || level === 'comprehensive',
  };
}

export function updateServiceGrants(account: AnyRow, action: string) {
  const grants = manualGrants(account);
  const enabled = action.startsWith('grant_');
  const service = action.slice(action.indexOf('_') + 1);
  if (service === 'packaging') grants.hasPackagingGrant = enabled;
  if (service === 'brokering') grants.hasBrokeringGrant = enabled;
  if (service === 'comprehensive') grants.hasComprehensiveGrant = enabled;
  if (service === 'templates') grants.hasTemplateBundleGrant = enabled;

  // Older bundle grants also wrote every individual template to the account.
  const legacyBundle = action === 'revoke_templates' && TEMPLATE_TYPES.every((key) => getGrantedTemplateTypes(account).includes(key));
  return {
    access_packaging: grants.hasPackagingGrant,
    access_comprehensive: grants.hasComprehensiveGrant,
    access_templates: grants.hasTemplateBundleGrant,
    service_level: grants.hasBrokeringGrant ? 'brokering' : grants.hasPackagingGrant ? 'packaging'
      : grants.hasComprehensiveGrant ? 'comprehensive' : grants.hasTemplateBundleGrant ? 'templates' : 'none',
    ...(legacyBundle ? { granted_template_types: [] } : {}),
  };
}
