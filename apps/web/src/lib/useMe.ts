import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export function useMe() {
    return useQuery({ queryKey: ['me'], queryFn: api.me.get });
}

/** The free plan's daily limits, or null when the account has everything. */
export function useLimits() {
    return useMe().data?.user.limits ?? null;
}
