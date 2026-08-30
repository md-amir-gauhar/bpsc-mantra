import { Hono } from 'hono';
import type { AuthVariables } from './auth.ts';

export type AppEnv = { Variables: AuthVariables };

export const router = () => new Hono<AppEnv>();
