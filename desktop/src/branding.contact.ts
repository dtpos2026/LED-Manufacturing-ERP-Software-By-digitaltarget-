/**
 * EDIT THIS FILE to change the contact details shown on the opening (splash) screen.
 * Leave a field empty ('' or []) and it is simply not shown. Then run:  npm run build   and   npm run dist
 */
export const CONTACT = {
  companyLine: 'Software & Technologies',
  phones: ['0345 1873354', '0322 2373354'] as string[],
  whatsapp: '923451873354',          // number with country code
  emails: ['digitaltarget.digital@gmail.com', 'digitaltarget2025@gmail.com'] as string[],
  website: '',
  address: '',
  social: { facebook: 'https://facebook.com/digitaltargetpk', instagram: 'https://instagram.com/digitaltarget_pk', youtube: '', linkedin: '' },
};
/** The address used for support / licence mail everywhere else in the software. */
export const SUPPORT_EMAIL = 'digitaltarget.digital@gmail.com';
export type Contact = typeof CONTACT;
