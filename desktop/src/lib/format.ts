export const pkr = (paisa: number) => 'PKR ' + Math.round(paisa / 100).toLocaleString('en-PK');
export const num = (n: number) => n.toLocaleString('en-PK');
export const shortDay = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const longDate = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
