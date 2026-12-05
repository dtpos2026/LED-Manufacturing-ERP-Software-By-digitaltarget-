/**
 * EDIT THIS FILE to show your contact details on the opening (splash) screen.
 * Leave a field empty ('' or []) and it is simply not shown. Then run:  npm run build   and   npm run dist
 */
export const CONTACT = {
  companyLine: 'Software & Technologies',
  phones: [] as string[],            // e.g. ['0345-0000000', '0300-0000000']
  whatsapp: '',                      // number with country code, e.g. '923450000000'
  email: '',                         // e.g. 'info@yourdomain.com'
  website: '',                       // e.g. 'https://yourdomain.com'
  address: '',                       // e.g. 'Office #, Street, City'
  social: { facebook: '', instagram: '', youtube: '', linkedin: '' },   // full https:// links
};
export type Contact = typeof CONTACT;
