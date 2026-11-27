import { fakeAsync, tick } from '@angular/core/testing';
import { Toast, ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;
  let visible: Toast[];

  beforeEach(() => {
    service = new ToastService();
    service.toasts$.subscribe(toasts => visible = toasts);
  });

  it('los de error quedan hasta que se cierran', fakeAsync(() => {
    service.error('No se pudo guardar');

    tick(60000);

    expect(visible.map(t => t.message)).toEqual(['No se pudo guardar']);
  }));

  it('clear saca todos los mensajes, también los de error', fakeAsync(() => {
    service.error('Tu sesion expiro');
    service.success('Guardado');

    service.clear();

    expect(visible).toEqual([]);
    tick(4000);
  }));
});
