import { describe, expect, it } from 'vitest';
import { cleanLink, type PageContent, readJob } from './page.ts';

const page = (changes: Partial<PageContent>): PageContent => ({
  url: 'https://jobs.example.com/1',
  title: 'Engineer | Acme careers',
  heading: '',
  shareTitle: '',
  siteName: '',
  structured: [],
  ...changes,
});

const posting = {
  '@type': 'JobPosting',
  title: 'Frontend  Engineer',
  hiringOrganization: { '@type': 'Organization', name: 'Acme' },
  jobLocation: { address: { addressLocality: 'Nairobi', addressCountry: 'KE' } },
  baseSalary: { currency: 'KES', value: { minValue: 200000, maxValue: 300000, unitText: 'MONTH' } },
};

describe('readJob', () => {
  it('reads the details a site gives to search engines', () => {
    expect(readJob(page({ structured: [JSON.stringify(posting)] }))).toEqual({
      title: 'Frontend Engineer',
      company: 'Acme',
      location: 'Nairobi, KE',
      salary: 'KES 200,000–300,000 per month',
      url: 'https://jobs.example.com/1',
    });
  });

  it('finds a post inside a list, after a broken block', () => {
    const structured = ['{ not json', JSON.stringify({ '@graph': [{ '@type': 'WebSite' }, posting] })];
    expect(readJob(page({ structured })).company).toBe('Acme');
  });

  it('shows remote jobs and single salaries', () => {
    const remote = {
      ...posting,
      jobLocationType: 'TELECOMMUTE',
      baseSalary: { currency: 'USD', value: 90000 },
    };
    expect(readJob(page({ structured: [JSON.stringify(remote)] }))).toMatchObject({
      location: 'Remote / Nairobi, KE',
      salary: 'USD 90,000',
    });
  });

  it('uses the heading and site name when there are no details', () => {
    expect(readJob(page({ heading: '\n Engineer ', siteName: 'Acme' }))).toMatchObject({
      title: 'Engineer',
      company: 'Acme',
    });
    expect(readJob(page({})).title).toBe('Engineer | Acme careers');
  });
});

describe('cleanLink', () => {
  it('drops tracking and keeps what identifies the post', () => {
    expect(cleanLink('https://a.example/job?id=7&utm_source=x&trk=y#apply')).toBe(
      'https://a.example/job?id=7',
    );
    expect(cleanLink('https://a.example/#/jobs/7')).toBe('https://a.example/#/jobs/7');
  });
  it('gives no link for browser pages', () => {
    expect(cleanLink('chrome://extensions')).toBe('');
  });
});
