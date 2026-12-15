export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessPayload) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => {
      open: () => void;
      on: (event: string, cb: (payload: { error?: { description?: string } }) => void) => void;
    };
  }
}

let razorpayLoadPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (razorpayLoadPromise) {
    return razorpayLoadPromise;
  }

  razorpayLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayLoadPromise = null;
          reject(new Error('Unable to load Razorpay Checkout SDK.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayLoadPromise = null;
      reject(new Error('Unable to load Razorpay Checkout SDK. Please check network connectivity.'));
    };
    document.body.appendChild(script);
  });

  return razorpayLoadPromise;
}

export async function openRazorpayCheckout(
  options: Omit<RazorpayCheckoutOptions, 'handler' | 'modal'>,
): Promise<RazorpaySuccessPayload> {
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Checkout SDK did not initialize.');
  }

  return new Promise<RazorpaySuccessPayload>((resolve, reject) => {
    let settled = false;
    const instance = new RazorpayCtor({
      ...options,
      handler: (payload) => {
        settled = true;
        resolve(payload);
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error('Payment checkout was cancelled before completion.'));
          }
        },
      },
    });

    instance.on('payment.failed', (evt) => {
      if (!settled) {
        settled = true;
        reject(new Error(evt?.error?.description || 'Gateway reported payment failure.'));
      }
    });

    instance.open();
  });
}
