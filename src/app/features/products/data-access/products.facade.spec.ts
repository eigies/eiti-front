import { FormBuilder } from '@angular/forms';
import { ProductsFacade } from './products.facade';

describe('ProductsFacade (ancho del catálogo)', () => {
  // Solo se prueban getters de presentación: el constructor no usa los servicios.
  const facade = () => {
    const unused = {} as never;
    return new ProductsFacade(new FormBuilder(), unused, unused, unused, unused, unused, unused, unused, unused, unused, unused, unused, unused, unused);
  };

  it('la tabla compacta mantiene el ancho normal de página', () => {
    const f = facade();
    f.catalogLayout = 'table';
    f.compactMode = true;

    expect(f.catalogFullWidth).toBeFalse();
  });

  it('con todas las columnas la tabla usa todo el ancho', () => {
    const f = facade();
    f.catalogLayout = 'table';
    f.compactMode = false;

    expect(f.catalogFullWidth).toBeTrue();
  });

  it('las tarjetas no se ensanchan aunque estén pedidas todas las columnas', () => {
    const f = facade();
    f.catalogLayout = 'cards';
    f.compactMode = false;

    expect(f.catalogFullWidth).toBeFalse();
  });

  it('la edición masiva siempre usa todo el ancho (muestra todas las columnas)', () => {
    const f = facade();
    f.catalogLayout = 'cards';
    f.compactMode = true;
    f.bulkEditMode = true;

    expect(f.catalogFullWidth).toBeTrue();
  });
});
