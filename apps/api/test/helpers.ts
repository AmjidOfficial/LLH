import request from 'supertest';
import { createApp } from '../src/app.js';

export const app = createApp();

export const OWNER = { email: 'owner@legacyleatherhouse.pk', password: 'ChangeMe-1998' };
export const STAFF_PASSWORD = 'Atelier-2026!x';

export type Agent = ReturnType<typeof request.agent>;

export function newAgent(): Agent {
  return request.agent(app);
}

export async function signedIn(email: string, password: string): Promise<Agent> {
  const agent = newAgent();
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
}
