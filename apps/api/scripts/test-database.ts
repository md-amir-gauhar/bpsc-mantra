/** Test scripts write sample data, so they must never run on the everyday or live database. */
export function isTestDatabase(address: string): boolean {
    const { hostname, pathname } = new URL(address);
    return hostname === 'localhost' && pathname.startsWith('/mantra_test');
}
