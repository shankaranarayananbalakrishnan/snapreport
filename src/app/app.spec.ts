import { TestBed } from '@angular/core/testing';
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { App } from './app';
import { provideRouter } from '@angular/router';

describe('App', () => {
  it('creates the app component', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('runs fast-check properties', () => {
    fc.assert(fc.property(fc.integer(), fc.integer(), (a, b) => a + b === b + a));
  });
});
