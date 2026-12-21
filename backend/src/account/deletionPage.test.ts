import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../db.js';
import { createServices } from '../services.js';
import { DELETION_CONTACT_EMAIL } from './deletionPage.js';

const app = buildApp(
  createServices(prisma, async () => {
    throw new Error('not used');
  }),
);

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('GET /delete-account (the page Google Play links to)', () => {
  it('is a public HTML page: no sign-in needed', async () => {
    const res = await app.inject({ method: 'GET', url: '/delete-account' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.body).toMatch(/^<!DOCTYPE html>/);
  });

  it('names the app, the in-app steps and a way to ask without the app', async () => {
    const { body } = await app.inject({ method: 'GET', url: '/delete-account' });
    expect(body).toContain('PocketBudz');
    expect(body).toContain('Account &amp; data');
    expect(body).toContain(`mailto:${DELETION_CONTACT_EMAIL}?subject=`);
  });

  it('says what is deleted and what is kept', async () => {
    const { body } = await app.inject({ method: 'GET', url: '/delete-account' });
    expect(body).toContain('What is deleted');
    expect(body).toContain('What is kept');
  });

  it('runs no scripts', async () => {
    const { body } = await app.inject({ method: 'GET', url: '/delete-account' });
    expect(body).not.toMatch(/<script/i);
  });
});
