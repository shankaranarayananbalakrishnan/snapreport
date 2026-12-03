import { Organisation, PortalUser } from '../models/auth.model';

export const ORG_ACME = 'org-acme';
export const ORG_BRIGHTLINE = 'org-brightline';
export const ORG_EXTERRO = 'org-exterro';

export const SEED_ORGANISATIONS: readonly Organisation[] = [
  { id: ORG_ACME, name: 'Acme Corp', kind: 'client' },
  { id: ORG_BRIGHTLINE, name: 'Brightline Ltd', kind: 'client' },
  { id: ORG_EXTERRO, name: 'Exterro', kind: 'internal' },
];

/** The mock Portal_User records. Staff use @exterro.com; clients use the reserved `.example` domain. */
export const SEED_USERS: readonly PortalUser[] = [
  {
    id: 'u-client-a',
    name: 'Alex Morgan',
    email: 'alex.morgan@acme.example',
    role: 'client',
    organisationId: ORG_ACME,
  },
  {
    id: 'u-client-b',
    name: 'Bianca Rossi',
    email: 'bianca.rossi@brightline.example',
    role: 'client',
    organisationId: ORG_BRIGHTLINE,
  },
  {
    id: 'u-support',
    name: 'Sam Carter',
    email: 'sam.carter@exterro.com',
    role: 'support',
    organisationId: ORG_EXTERRO,
    teamIds: ['support-l1'],
  },
  {
    id: 'u-dev',
    name: 'Dev Patel',
    email: 'dev.patel@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['platform-eng', 'integrations'],
  },
  {
    id: 'u-support-lead',
    name: 'Priya Nair',
    email: 'priya.nair@exterro.com',
    role: 'supportLead',
    organisationId: ORG_EXTERRO,
    teamIds: ['support-l1', 'legal-hold'],
  },
  {
    id: 'u-eng-lead',
    name: 'Sathiaseelan Kuppusamy',
    email: 'sathiaseelan.kuppusamy@exterro.com',
    role: 'engineeringLead',
    organisationId: ORG_EXTERRO,
    teamIds: ['platform-eng', 'security-access'],
  },
  // Extra team members: assignable on tickets, no portal login.
  {
    id: 'u-dev-ivy',
    name: 'Ivy Chen',
    email: 'ivy.chen@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['support-l1'],
  },
  {
    id: 'u-dev-lena',
    name: 'Lena Ortiz',
    email: 'lena.ortiz@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['legal-hold'],
  },
  {
    id: 'u-dev-jon',
    name: 'Jon Weiss',
    email: 'jon.weiss@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['platform-eng', 'data-infra'],
  },
  {
    id: 'u-dev-raj',
    name: 'Raj Mehta',
    email: 'raj.mehta@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['data-infra'],
  },
  {
    id: 'u-dev-sofia',
    name: 'Sofia Alvarez',
    email: 'sofia.alvarez@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['security-access'],
  },
  {
    id: 'u-dev-tom',
    name: 'Tom Becker',
    email: 'tom.becker@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['integrations'],
  },
  {
    id: 'u-dev-nina',
    name: 'Nina Gomez',
    email: 'nina.gomez@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['qa'],
  },
  {
    id: 'u-dev-omar',
    name: 'Omar Haddad',
    email: 'omar.haddad@exterro.com',
    role: 'developer',
    organisationId: ORG_EXTERRO,
    teamIds: ['deployment'],
  },
];
