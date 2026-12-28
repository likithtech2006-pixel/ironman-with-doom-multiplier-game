import {inject} from './vendor/analytics.js';

// Each game has its own Vercel project. Count the outer page once.
if (window === window.top && location.hostname.endsWith('.vercel.app')) {
  inject({mode: 'production'});
}
