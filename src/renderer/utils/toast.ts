import {
  APP_SHOW_TOAST_EVENT,
  type ToastEventDetail,
  ToastTone,
} from '../components/Toast';

type ToastOptions = Omit<ToastEventDetail, 'message' | 'tone'>;

export const emitToast = (
  message: string,
  tone: ToastTone = ToastTone.Info,
  options: ToastOptions = {},
): void => {
  window.dispatchEvent(new CustomEvent(APP_SHOW_TOAST_EVENT, {
    detail: { message, tone, ...options } satisfies ToastEventDetail,
  }));
};

export const emitErrorToast = (
  message: string,
  options: ToastOptions = {},
): void => {
  emitToast(message, ToastTone.Error, options);
};
