'use client';

import { useEffect, useState, type ReactNode } from 'react';

export default function SiteFrame({ children, header, footer }: {
  children: ReactNode;
  header: ReactNode;
  footer: ReactNode;
}) {
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    setEmbedded(window.parent !== window && new URLSearchParams(window.location.search).get('embedded') === '1');
  }, []);

  return (
    <>
      {!embedded && header}
      <main className={embedded ? undefined : 'pt-16'}>{children}</main>
      {!embedded && footer}
    </>
  );
}
