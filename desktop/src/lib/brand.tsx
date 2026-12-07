import { useCompany } from './company';
import { useTheme } from './theme';

/** Who is shown as "the brand": the theme's own logo and name, or the customer's company logo and name (Settings > Appearance). */
export function useBrand() {
  const co = useCompany(); const { theme } = useTheme();
  const company = theme.brandSource === 'company' && !!(co.logo || co.name);
  return {
    company,
    logo: company ? co.logo : theme.logoUrl ?? '',
    name: (company ? co.name || theme.brandName : theme.brandName).trim(),
    tagline: company ? co.tagline : '',
    /** Built-in vector mark, used when the theme has no uploaded logo. */
    vMark: /^v/i.test(theme.brandName),
  };
}
