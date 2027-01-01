import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export function useMe() {
    return useQuery({ queryKey: ['me'], queryFn: api.me.get });
}

/** The daily limits of an account without any plan, or null. With one product, the other still has its free questions. */
export function useLimits() {
    return useMe().data?.user.limits ?? null;
}
