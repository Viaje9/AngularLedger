import { expectRequest } from '@src/app/testing/expect-request';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { client } from '../../api/generated/client.gen';
import { authFailureInterceptor } from '../interceptors/auth-failure.interceptor';
import { AuthService } from './auth.service';

describe('AuthService 導覽登入狀態', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let httpClient: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authFailureInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    httpClient = TestBed.inject(HttpClient);
    client.setConfig({ httpClient });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('同時的檢查共用一次請求，成功後換頁不再請求 /me', async () => {
    const first = auth.isSignedIn();
    const second = auth.isSignedIn();
    (await expectRequest(http, '/api/v1/me')).flush({ account: { id: 'account-1' } });
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(auth.accountId).toBe('account-1');
    expect(await auth.isSignedIn()).toBe(true);
    http.expectNone('/api/v1/me');
  });

  it('API 回 401 後清掉狀態，下次檢查重新請求 /me', async () => {
    const first = auth.isSignedIn();
    (await expectRequest(http, '/api/v1/me')).flush({ account: { id: 'account-1' } });
    await first;

    httpClient.get('/api/v1/tags').subscribe({ error: () => undefined });
    http.expectOne('/api/v1/tags').flush(
      { error: { code: 'UNAUTHENTICATED' } },
      { status: 401, statusText: 'Unauthorized' },
    );
    expect(auth.accountId).toBeNull();

    const second = auth.isSignedIn();
    (await expectRequest(http, '/api/v1/me')).flush({ account: { id: 'account-2' } });
    await second;
    expect(auth.accountId).toBe('account-2');
  });

  it('失效前尚未完成的 /me 不能恢復舊身分', async () => {
    const signedIn = auth.isSignedIn();
    const pending = await expectRequest(http, '/api/v1/me');

    auth.invalidate();
    pending.flush({ account: { id: 'old-account' } });
    expect(await signedIn).toBe(false);
    expect(auth.accountId).toBeNull();
  });
});
