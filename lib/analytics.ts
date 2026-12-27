/**
 * Centralized GA4 Analytics Utility
 * 
 * Type-safe event tracking with GA4 recommended events.
 * Includes dev mode guards, parameter validation, and UTM persistence.
 */

// ============================================================================
// Type Definitions
// ============================================================================

declare global {
  interface Window {
    gtag?: (
      command: 'config' | 'event' | 'consent' | 'js' | 'set',
      targetId: string | Date | Record<string, unknown>,
      params?: Record<string, unknown>
    ) => void;
    dataLayer?: unknown[];
  }
}

// GA4 Recommended Event Names
export type GA4EventName =
  | 'page_view'
  | 'generate_lead'
  | 'select_item'
  | 'select_content'
  | 'file_download'
  // Custom events
  | 'lead_submission_error'
  | 'phone_click'
  | 'email_click'
  | 'outbound_click'
  | 'scroll'
  | 'page_section_view'
  | 'cta_click'
  | 'calculator_interaction'
  | 'calculator_result'
  | 'begin_checkout'
  | 'sign_up';

// Event Parameter Types
export interface PageViewParams {
  page_location?: string;
  page_path: string;
  page_title?: string;
}

export interface GenerateLeadParams {
  form_id: 'loan_interest' | 'contact' | 'dscr_result';
  submission_method: 'resend';
  loan_amount?: number;
  loan_purpose?: string;
  dscr_band?: string;
  dscr_value?: number;
  funding_amount_range?: string;
  service_interest?: string;
  lead_source?: string;
  status: 'success';
  value?: number;
  currency?: string;
}

export interface LeadSubmissionErrorParams {
  form_id: 'loan_interest' | 'contact' | 'dscr_result';
  error_stage: 'validation' | 'network' | 'server';
  message?: string;
}

export interface SelectItemParams {
  item_list_id: string;
  item_list_name?: string;
  items: Array<{
    item_id: string;
    item_name: string;
    item_category?: string;
  }>;
}

export interface SelectContentParams {
  content_type: 'phone' | 'email' | 'link' | 'engagement' | 'cta' | 'section';
  link_text?: string;
  link_url?: string;
}

export interface FileDownloadParams {
  file_name: string;
  file_extension: string;
  link_url: string;
}

export interface PhoneClickParams {
  link_text?: string;
  link_url: string;
}

export interface EmailClickParams {
  link_text?: string;
  link_url: string;
}

export interface OutboundClickParams {
  link_domain: string;
  link_url: string;
}

export interface ScrollParams {
  percent_scrolled: 90;
}

export interface PageSectionViewParams {
  page_template: string;
  section_id: string;
  section_label?: string;
}

export interface CtaClickParams {
  page_template: string;
  section_id: string;
  cta_id: string;
  cta_label: string;
  destination_url?: string;
}

export interface CalculatorInteractionParams {
  page_template: string;
  placement?: string;
  interaction_name: string;
  loan_purpose?: string;
  dscr_band?: string;
  dscr_value?: number;
  loan_amount?: number;
  monthly_income?: number;
  monthly_debt_service?: number;
  benchmark_gap?: number;
  assumption_rate?: number;
  assumption_term_months?: number;
  assumption_down_payment_pct?: number;
  recommended_action?: string;
  readiness_score?: number;
  readiness_band?: string;
  completeness_pct?: number;
}

export interface CheckoutParams {
  item_id: string;
  item_name: string;
  value?: number;
  currency?: string;
}

export interface SignUpParams {
  method: string;
  redirect_to?: string;
}

export type EventParams =
  | PageViewParams
  | GenerateLeadParams
  | LeadSubmissionErrorParams
  | SelectItemParams
  | SelectContentParams
  | FileDownloadParams
  | PhoneClickParams
  | EmailClickParams
  | OutboundClickParams
  | ScrollParams
  | PageSectionViewParams
  | CtaClickParams
  | CalculatorInteractionParams
  | CheckoutParams
  | SignUpParams;

// ============================================================================
// Configuration
// ============================================================================

const IS_DEV = process.env.NODE_ENV === 'development';
const IS_BROWSER = typeof window !== 'undefined';

// Allowed parameter keys (security: prevent PII leakage)
const ALLOWED_PARAMS = new Set([
  'page_location',
  'page_path',
  'page_title',
  'form_id',
  'submission_method',
  'loan_amount',
  'loan_purpose',
  'funding_amount_range',
  'service_interest',
  'lead_source',
  'status',
  'value',
  'currency',
  'send_to',
  'error_stage',
  'message',
  'item_list_id',
  'item_list_name',
  'items',
  'content_type',
  'link_text',
  'link_url',
  'file_name',
  'file_extension',
  'link_domain',
  'percent_scrolled',
  'page_template',
  'section_id',
  'section_label',
  'cta_id',
  'cta_label',
  'destination_url',
  'placement',
  'interaction_name',
  'dscr_band',
  'dscr_value',
  'monthly_income',
  'monthly_debt_service',
  'benchmark_gap',
  'assumption_rate',
  'assumption_term_months',
  'assumption_down_payment_pct',
  'recommended_action',
  'readiness_score',
  'readiness_band',
  'completeness_pct',
  'item_id',
  'item_name',
  'method',
  'redirect_to',
  // UTM parameters
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
]);

// ============================================================================
// Core Functions
// ============================================================================

/**
 * Get GA4 Measurement ID from environment
 */
export function getMeasurementId(): string | undefined {
  return process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
}

export const DEFAULT_GOOGLE_ADS_ID = 'AW-18441521885';

export function getGoogleAdsId(): string | undefined {
  return process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || DEFAULT_GOOGLE_ADS_ID;
}

export const DEFAULT_GOOGLE_ADS_LEAD_CONVERSION_LABEL = 'bp5uCJDZ2_IcEN2VzdlE';

export function getGoogleAdsLeadConversionLabel(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_GOOGLE_ADS_LEAD_CONVERSION_LABEL ||
    DEFAULT_GOOGLE_ADS_LEAD_CONVERSION_LABEL
  );
}

export function getGoogleAdsCheckoutConversionLabel(): string | undefined {
  return process.env.NEXT_PUBLIC_GOOGLE_ADS_CHECKOUT_CONVERSION_LABEL;
}

/**
 * Check if analytics is enabled
 */
export function isAnalyticsEnabled(): boolean {
  return (
    IS_BROWSER &&
    !!(getMeasurementId() || getGoogleAdsId()) &&
    typeof window.gtag === 'function'
  );
}

/**
 * Sanitize event parameters (remove disallowed keys)
 */
function sanitizeParams<T extends object>(params?: T): Record<string, unknown> {
  if (!params) return {};

  const sanitized: Record<string, unknown> = {};
  const disallowed: string[] = [];

  for (const [key, value] of Object.entries(params)) {
    if (ALLOWED_PARAMS.has(key)) {
      sanitized[key] = value;
    } else {
      disallowed.push(key);
    }
  }

  if (IS_DEV && disallowed.length > 0) {
    console.warn(
      `[Analytics] Disallowed parameters removed:`,
      disallowed,
      '\nAllowed params:',
      Array.from(ALLOWED_PARAMS)
    );
  }

  return sanitized;
}

/**
 * Track a custom event
 */
export function track(
  eventName: GA4EventName,
  params?: EventParams
): void {
  if (!isAnalyticsEnabled()) {
    if (IS_DEV) {
      console.log(`[Analytics] ${eventName}`, params);
    }
    return;
  }

  try {
    const sanitizedParams = sanitizeParams(params);
    
    if (IS_DEV) {
      console.log(`[Analytics] Tracking: ${eventName}`, sanitizedParams);
    }

    window.gtag!('event', eventName, sanitizedParams);
    window.dataLayer?.push({ event: eventName, ...sanitizedParams });
  } catch (error) {
    console.error('[Analytics] Error tracking event:', error);
  }
}

/**
 * Track page view (for SPA navigation)
 */
export function trackPageview(path: string, title?: string): void {
  if (!isAnalyticsEnabled()) {
    if (IS_DEV) {
      console.log(`[Analytics] page_view`, { path, title });
    }
    return;
  }

  try {
    const params: PageViewParams = {
      page_path: path,
      page_location: window.location.href,
      page_title: title || document.title,
    };

    if (IS_DEV) {
      console.log('[Analytics] Page view:', params);
    }

    const sanitizedParams = sanitizeParams(params);
    window.gtag!('event', 'page_view', sanitizedParams);
    window.dataLayer?.push({ event: 'page_view', ...sanitizedParams });
  } catch (error) {
    console.error('[Analytics] Error tracking page view:', error);
  }
}

/**
 * Track outbound link click
 */
export function trackOutboundLink(url: string): void {
  try {
    const urlObj = new URL(url);
    const currentDomain = window.location.hostname;

    // Only track if it's actually external
    if (urlObj.hostname !== currentDomain) {
      track('outbound_click', {
        link_domain: urlObj.hostname,
        link_url: url,
      });
    }
  } catch (error) {
    console.error('[Analytics] Error tracking outbound link:', error);
  }
}

/**
 * Track phone click
 */
export function trackPhoneClick(phoneNumber: string, linkText?: string): void {
  track('phone_click', {
    link_url: phoneNumber,
    link_text: linkText,
  });
}

/**
 * Track email click
 */
export function trackEmailClick(email: string, linkText?: string): void {
  // Redact email for privacy - only track that email was clicked
  track('email_click', {
    link_url: 'mailto', // Don't send actual email
    link_text: linkText,
  });
}

/**
 * Track file download
 */
export function trackFileDownload(url: string, fileName?: string): void {
  const name = fileName || url.split('/').pop() || 'unknown';
  const extension = name.split('.').pop() || 'unknown';

  track('file_download', {
    file_name: name,
    file_extension: extension,
    link_url: url,
  });
}

// ============================================================================
// UTM & Campaign Tracking
// ============================================================================

const UTM_STORAGE_KEY = 'ga4_utm_params';
const UTM_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid'];

/**
 * Capture and store UTM parameters from URL
 */
export function captureUTMParams(): void {
  if (!IS_BROWSER) return;

  try {
    const urlParams = new URLSearchParams(window.location.search);
    const utmData: Record<string, string> = {};
    let hasUTM = false;

    UTM_PARAMS.forEach((param) => {
      const value = urlParams.get(param);
      if (value) {
        utmData[param] = value;
        hasUTM = true;
      }
    });

    if (hasUTM) {
      localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(utmData));
      if (IS_DEV) {
        console.log('[Analytics] UTM params captured:', utmData);
      }
    }
  } catch (error) {
    console.error('[Analytics] Error capturing UTM params:', error);
  }
}

/**
 * Get stored UTM parameters
 */
export function getStoredUTMParams(): Record<string, string> {
  if (!IS_BROWSER) return {};

  try {
    const stored = localStorage.getItem(UTM_STORAGE_KEY);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

/**
 * Get lead source from stored UTM params
 */
export function getLeadSource(): string | undefined {
  const utmParams = getStoredUTMParams();
  if (utmParams.gclid) return 'google';
  return utmParams.utm_source || undefined;
}

// ============================================================================
// Consent Mode
// ============================================================================

export type ConsentParams = {
  ad_storage?: 'granted' | 'denied';
  analytics_storage?: 'granted' | 'denied';
  ad_user_data?: 'granted' | 'denied';
  ad_personalization?: 'granted' | 'denied';
};

/**
 * Update consent mode
 */
export function updateConsent(params: ConsentParams): void {
  if (!isAnalyticsEnabled()) return;

  try {
    window.gtag!('consent', 'update', params);
    if (IS_DEV) {
      console.log('[Analytics] Consent updated:', params);
    }
  } catch (error) {
    console.error('[Analytics] Error updating consent:', error);
  }
}

/**
 * Set default consent (call before GA4 loads)
 */
export function setDefaultConsent(params: ConsentParams): void {
  if (!IS_BROWSER) return;

  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(['consent', 'default', params]);
    if (IS_DEV) {
      console.log('[Analytics] Default consent set:', params);
    }
  } catch (error) {
    console.error('[Analytics] Error setting default consent:', error);
  }
}

// ============================================================================
// Scroll Tracking
// ============================================================================

let scrollTracked = false;

/**
 * Track scroll depth (fires once at 90%)
 */
export function initScrollTracking() {
  if (!IS_BROWSER || scrollTracked) return;

  const handleScroll = () => {
    const scrollPercent =
      (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight;

    if (scrollPercent >= 0.9 && !scrollTracked) {
      scrollTracked = true;
      track('scroll', { percent_scrolled: 90 });
      window.removeEventListener('scroll', handleScroll);
    }
  };

  window.addEventListener('scroll', handleScroll, { passive: true });
  return () => window.removeEventListener('scroll', handleScroll);
}

/**
 * Reset scroll tracking (call on route change)
 */
export function resetScrollTracking(): void {
  scrollTracked = false;
}

// ============================================================================
// Engagement Timing
// ============================================================================

let engagementEvents = 0;
const MAX_ENGAGEMENT_EVENTS = 2;

/**
 * Track engagement timing (10s and 30s heartbeats)
 */
export function initEngagementTracking() {
  if (!IS_BROWSER) return;

  // 10 second heartbeat
  const first = setTimeout(() => {
    if (engagementEvents < MAX_ENGAGEMENT_EVENTS) {
      track('select_content', {
        content_type: 'engagement',
        link_text: '10s',
      });
      engagementEvents++;
    }
  }, 10000);

  // 30 second heartbeat
  const second = setTimeout(() => {
    if (engagementEvents < MAX_ENGAGEMENT_EVENTS) {
      track('select_content', {
        content_type: 'engagement',
        link_text: '30s',
      });
      engagementEvents++;
    }
  }, 30000);
  return () => {
    clearTimeout(first);
    clearTimeout(second);
  };
}

/**
 * Reset engagement tracking (call on route change)
 */
export function resetEngagementTracking(): void {
  engagementEvents = 0;
}

// ============================================================================
// Global Click Listener
// ============================================================================

/**
 * Initialize global click tracking for tel, mailto, and outbound links
 */
export function initClickTracking(): void {
  if (!IS_BROWSER) return;

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const link = target.closest('a');

    if (!link) return;

    // Skip if explicitly ignored
    if (link.dataset.analytics === 'ignore') return;

    const href = link.getAttribute('href');
    if (!href) return;

    const linkText = link.textContent?.trim();

    if (link.dataset.articleCta) {
      trackCtaClick({
        page_template: 'blog_article',
        section_id: link.dataset.articleCta,
        cta_id: href,
        cta_label: linkText || href,
        destination_url: href,
      });
    }

    // Track tel: links
    if (href.startsWith('tel:')) {
      trackPhoneClick(href, linkText);
    }
    // Track mailto: links
    else if (href.startsWith('mailto:')) {
      trackEmailClick(href, linkText);
    }
    // Track outbound links
    else if (href.startsWith('http') && link.target === '_blank') {
      trackOutboundLink(href);
    }
    // Track file downloads
    else if (href.match(/\.(pdf|doc|docx|xls|xlsx|zip|csv)$/i)) {
      trackFileDownload(href, linkText);
    }
  });
}

export function trackSectionView(params: PageSectionViewParams): void {
  track('page_section_view', params);
}

export function trackCtaClick(params: CtaClickParams): void {
  track('cta_click', params);
}

export function trackCalculatorInteraction(params: CalculatorInteractionParams): void {
  track('calculator_interaction', params);
}

export function trackCalculatorResult(params: CalculatorInteractionParams): void {
  track('calculator_result', params);
}

export function trackGoogleAdsConversion(
  label: string | undefined,
  params: Record<string, unknown> = {},
): void {
  const adsId = getGoogleAdsId();
  if (!adsId || !label || !IS_BROWSER || typeof window.gtag !== 'function') return;

  const conversionParams = sanitizeParams({
    ...params,
    send_to: `${adsId}/${label}`,
  });

  try {
    window.gtag('event', 'conversion', conversionParams);
  } catch (error) {
    console.error('[Analytics] Error tracking Google Ads conversion:', error);
  }
}

export function trackLeadConversion(params: GenerateLeadParams): void {
  track('generate_lead', params);
  trackGoogleAdsConversion(getGoogleAdsLeadConversionLabel());
}

export function trackBeginCheckout(params: CheckoutParams): void {
  track('begin_checkout', params);
  trackGoogleAdsConversion(getGoogleAdsCheckoutConversionLabel(), {
    value: params.value,
    currency: params.currency,
  });
}

export function trackSignUp(params: SignUpParams): void {
  track('sign_up', params);
}

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize all analytics tracking
 * Call this once on app mount
 */
export function initAnalytics(): void {
  if (!IS_BROWSER) return;

  captureUTMParams();
  initClickTracking();
  
  if (IS_DEV) {
    console.log('[Analytics] Initialized', {
      measurementId: getMeasurementId(),
      enabled: isAnalyticsEnabled(),
    });
  }
}
