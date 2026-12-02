import { Container } from '@cloudflare/containers';

export class SomoyApi extends Container {
  defaultPort = 8000;
  pingEndpoint = 'container/health';

  constructor(ctx, env) {
    super(ctx, env);
    this.envVars = {
      MONGODB_URI: env.MONGODB_URI ?? '',
      MONGODB_DB: env.MONGODB_DB ?? 'somoy',
      JWT_SECRET: env.JWT_SECRET ?? '',
      SOMOY_FRONTEND_ORIGINS: env.SOMOY_FRONTEND_ORIGINS ?? '',
    };
  }
}

export default {
  fetch(request, env) {
    return env.SOMOY_API.getByName('api').fetch(request);
  },
};
