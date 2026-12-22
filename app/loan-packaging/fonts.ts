import { Merriweather, Public_Sans } from 'next/font/google';

export const headingFont = Merriweather({
  subsets: ['latin'],
  weight: ['700', '900'],
  variable: '--font-bla-heading',
});

export const bodyFont = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bla-body',
});
