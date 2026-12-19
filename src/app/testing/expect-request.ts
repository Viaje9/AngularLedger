import type { HttpTestingController } from '@angular/common/http/testing';
import { vi } from 'vitest';

// The generated SDK prepares requests asynchronously before calling HttpClient.
export function expectRequest(http: HttpTestingController, match: Parameters<HttpTestingController['expectOne']>[0]) {
  return vi.waitFor(() => http.expectOne(match), { interval: 1 });
}
