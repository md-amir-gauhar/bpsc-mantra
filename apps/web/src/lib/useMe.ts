import { useQuery } from '@tanstack/react-query';
import type { FreeTry } from '@mantra/shared';
import { api } from './api';
import type { Me } from './types';

export function useMe() {
    return useQuery({ queryKey: ['me'], queryFn: api.me.get });
}

/** The daily limits of an account without any plan, or null. With one product, the other still has its free questions. */
export function useLimits() {
    return useMe().data?.user.limits ?? null;
}

/** Whether this learner still has the free try, has used it, or does not need it. */
export function freeTry(user: Me, kind: FreeTry): 'not needed' | 'free' | 'used' {
    if (user.access[kind === 'magazine' ? 'current_affairs' : 'general_studies']) return 'not needed';
    return user.tries.some((used) => used.kind === kind) ? 'used' : 'free';
}
