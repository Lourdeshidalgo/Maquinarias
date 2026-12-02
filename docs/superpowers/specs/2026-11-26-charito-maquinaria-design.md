# Charito: Stock, variantes, movimientos, Punto de venta, catálogo para clientes y despiece

Fecha: 2026-11-26 · Rama: `feature/maquinaria` (sobre el módulo "Maquinaria y repuestos" ya hecho en esa rama)

## Por qué

Charito vende máquinas, repuestos de esas máquinas y hace servicio técnico. Trabaja con unos 15
proveedores, así que maneja miles de artículos, y muchas veces el mismo repuesto existe en varias
versiones (original, genérico, el mismo de otro proveedor más caro).

Hoy le cuesta **encontrar lo que el cliente pide**. El Punto de venta busca solo por nombre, código y
categoría, y busca la frase entera tal cual. Los repuestos se piden por N° de parte o por modelo de
máquina ("el filtro de la MS 250"), y eso no lo encuentra. Tampoco sabe, desde Stock, de qué
proveedor vino cada cosa, dónde está guardada o qué pasó con ella (si se usó en una reparación).

Y quiere **mandarles a sus clientes un catálogo con fotos y precios**, aunque algunas cosas no las
tenga en el momento.

Todo esto es solo para las empresas con el módulo **Maquinaria y repuestos** (`Empresa.moduloMaquinaria`).
Las demás siguen con el sistema convencional. El objetivo de Natalia es no volver a tener versiones
específicas de un cliente filtrándose a los demás.

## Objetivos

1. Que en el mostrador se encuentre el repuesto en segundos, por cualquier dato con el que lo pidan.
2. Que Stock muestre todo lo que Charito tiene **y** lo que puede conseguir, distinguiendo claramente lo que no hay.
3. Que cada versión de un repuesto tenga su stock y su precio, y se venda primero la más barata hasta que se termine.
4. Que se pueda ver la historia de cada producto: ventas, servicio técnico, cargas, correcciones.
5. Que Charito mande por WhatsApp un PDF con fotos y precios de una categoría o búsqueda.
6. Que para cada modelo de máquina haya un despiece para encontrar sus repuestos.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que algo de esto les aparezca a empresas sin el módulo.
- Que se venda por error algo que no está (en rojo).
- Que el catálogo para clientes muestre costos, proveedores o cantidades de stock.
- Que se rompa el escáner de código de barras del Punto de venta.
- Que el precio deje de seguir al dólar y la ganancia, como hoy.

## Fuera de alcance

- **Etapa 2 del catálogo para clientes:** una página web pública con link fijo y buscador. Va en otro spec.
- Números clickeables sobre el dibujo del despiece.
- Importar despieces desde PDF o desde la web de un fabricante (Charito los carga a mano).
- Reconstruir movimientos de stock anteriores a esta versión.
- Cambiar el módulo de Costos y listas, salvo lo indicado en "Variantes desde una lista".

## Enfoques considerados

| Decisión | Enfoque elegido | Descartado | Por qué |
|---|---|---|---|
| Versión para Charito | Interruptor por empresa (`moduloMaquinaria`), un solo código | Rama `maquinaria` como sistema aparte | Una sola base y un solo deploy; los arreglos generales llegan a todos. Lo eligió Natalia. |
| Encontrar productos al vender | Arreglar la búsqueda del Punto de venta | Carrito en Catálogo/Stock que lleva al Punto de venta | Ataca el problema donde se cobra; no hay dos lugares para armar ventas. Lo eligió Natalia. |
| Catálogo para clientes | PDF con fotos ahora, web después | Web pública ya | El PDF ya existe y se manda por WhatsApp. Lo eligió Natalia (pidió PDF, y la web después). |
| Variantes | Cada variante es un `Producto` propio, agrupado bajo un repuesto madre | Usar `ProveedorProducto` (varios proveedores del mismo producto) | `ProveedorProducto` comparte un solo stock y un solo precio; Charito separa el stock y vende primero el barato. |
| Despiece | Lista por modelo con dibujo opcional (solo imagen) | Dibujo con zonas clickeables tipo Stihl | Charito lo tipea pieza por pieza; las zonas clickeables multiplican el trabajo de carga. |

---

## 1. Movimientos de stock (base de todo lo demás)

**Nuevo modelo `MovimientoStock`:** `empresaId`, `productoId`, `fecha`, `usuarioId?`, `tipo`,
`cantidad` (con signo: + entra, − sale), `stockResultante`, `ventaId?`, `ordenServicioId?`,
`importacionId?`, `detalle?`. Índices por `(empresaId, productoId, fecha)`.

**Tipos y dónde se registran** (cada lugar que hoy toca `stockActual`):

| Tipo | Dónde está hoy el cambio |
|---|---|
| `VENTA` | `app/api/tenant/ventas/route.ts` (decrement) |
| `ANULACION` (nota de crédito) | `app/api/tenant/ventas/[id]/nota-credito/route.ts` (increment) |
| `SERVICIO_DESCUENTO` / `SERVICIO_DEVOLUCION` | `lib/servicio/ordenes.ts` (al descontar / restituir por cambio de estado) |
| `INGRESO` / `EGRESO` / `AJUSTE` | `app/api/tenant/productos/route.ts` PUT (`tipoAjuste`) |
| `CORRECCION` (edición directa del número) | `app/api/tenant/productos/route.ts` PATCH (`stockActual`) |
| `ALTA` (stock inicial al crear) | `app/api/tenant/productos/route.ts` POST |
| `PASO_A_STOCK` / `INGRESO` desde catálogo | `app/api/tenant/catalogo/route.ts` ("Agregar a Stock" / "Cargar stock") |

- El movimiento se escribe **en la misma transacción** que el cambio de stock. Si no, se desfasa.
- *Decisión de Claude:* se registra para **todas** las empresas (es invisible y barato, y así cualquier
  empresa que active el módulo después ya tiene historia). La pantalla se ve solo con el módulo.
- Empieza a registrar desde que se publique. No hay movimientos anteriores, y la pantalla lo dice:
  "Los movimientos se registran desde el DD/MM/AAAA".

**Pantalla:** la ⚙ de cada producto o variante en Stock abre un panel con la lista, del más nuevo al
más viejo: fecha, quién, tipo, cantidad (+/−), cómo quedó, y link al origen (venta, orden de servicio,
importación). Filtro por tipo. Paginado.

## 2. Stock (para empresas con el módulo)

- **Muestra todo:** los productos de Stock **y** los "solo de catálogo" (`soloCatalogo = true`).
  Esto da vuelta, a propósito, la regla del spec del 24/11 que los dejaba fuera de Stock.
- **Columnas:** código, nombre, ubicación, proveedor (preferido), stock, precio, ⚙ movimientos.
- **En rojo:** todo producto con stock ≤ 0 o `soloCatalogo`. Interruptor "Solo lo que tengo".
- **Variantes:** el repuesto madre se ve como una fila con el stock total. Al desplegarla aparece una
  fila por variante, cada una con su código, tipo, proveedor, ubicación, stock, precio y ⚙ (ver sección 3).
- La búsqueda es la de siempre (`lib/productos-busqueda.ts`), con el agregado del despiece (sección 6).
- Para empresas **sin** el módulo, Stock queda exactamente como está.

## 3. Variantes

**Qué son:** versiones del mismo repuesto que Charito guarda y vende por separado: original, genérico,
o la misma pieza de otro proveedor (Charito los separa y vende el barato hasta que se termine).

**Modelo:**
- Nuevo `RepuestoGrupo` (el "madre"): `empresaId`, `nombre`, `categoria?`, `imagenUrl?`.
- `Producto` suma `grupoId?` y `varianteTipo?` (texto: "Original", "Genérico", "Alternativo"…, con
  esas tres como sugerencia y libre para escribir otro).
- Cada variante sigue siendo un `Producto` completo: su código, proveedor, costo, precio (calculado
  como siempre con dólar y ganancia), stock, ubicación, foto y movimientos.

**Cargar variantes (en Stock):**
- En un producto: **"Agregar variante"** crea un producto nuevo en el mismo grupo (si el producto no
  tenía grupo, se crea con su nombre). Copia nombre y categoría; pide código, tipo, proveedor, costo
  o precio, stock y ubicación.
- **"Agrupar con…"** une productos que ya existen (por ejemplo, dos que vinieron de listas distintas).
- **"Sacar del grupo"** deja la variante como producto suelto.

**Variantes desde una lista (importación):** hoy, cuando otro proveedor usa el mismo código, la vista
previa pregunta si es el mismo producto. *Decisión de Claude:* con el módulo, esa pregunta suma una
tercera opción **"Es una variante"**, que crea el artículo como producto nuevo en el mismo grupo, con
su proveedor y su precio. Si no, cada lista nueva pisaría el costo de la otra en un solo producto.

**Vender (regla "el más barato primero"):**
- Al buscar en el Punto de venta, las variantes de un grupo salen juntas.
- Dentro de **cada tipo** (por ejemplo, entre los "Original"), primero aparece la variante **más
  barata con stock**, marcada **"Vender primero"**. Las demás, debajo, con su precio.
- *Decisión de Claude:* la regla no mezcla tipos. Original y genérico se muestran cada uno con su
  precio, porque ahí elige el cliente; no se ofrece primero el genérico a quien vino por el original.
- Cuando la barata llega a 0, se pone en rojo y la siguiente pasa a ser la primera.
- *Decisión de Claude:* "más barata" se mide por **precio de venta** (lo que paga el cliente), no por costo.
- *Decisión de Claude:* "Vender primero" es una **marca y un aviso**, no un bloqueo. Si se agrega una
  variante más cara del mismo tipo mientras la barata tiene stock, el Punto de venta avisa ("Hay una más
  barata con stock: …") y deja seguir. Un bloqueo frenaría ventas reales (el cliente quiere esa marca).

**Códigos de las variantes:** *decisión de Claude.* Cada variante tiene su propio `Producto.codigo`
(único por empresa, como hoy). Si al crearla el código que se quiere ya existe, se usa el mecanismo que
ya tiene la importación para un código libre (sufijo). El código del proveedor queda en su
`ProveedorProducto.codigoProveedor`, como hoy, así las importaciones siguientes encuentran cada variante
por su proveedor. **Escáner:** busca coincidencia exacta en código y códigos alternativos. Si coincide con
una sola variante, la agrega; si coincide con varias, muestra las opciones para elegir (con "Vender
primero" marcada), nunca agrega una al azar.

**Convivencia con `ProveedorProducto`:** *decisión de Claude.* Sigue igual: un producto (o una variante)
puede tener varios proveedores con su costo y uno preferido, y el comparador sigue funcionando. Las
variantes son para cuando Charito separa stock y precio. No se convierte ningún dato existente: si
Charito quiere separar un producto que hoy tiene dos proveedores, usa "Agregar variante" o "Agrupar con…".
La columna "proveedor" de Stock muestra el preferido.

## 4. Punto de venta: búsqueda

- **Busca igual que Stock**, en el servidor, con `filtroBusquedaProducto`: nombre, código, códigos
  alternativos, N° de parte, marca, compatibles, ubicación (y despiece), varias palabras en cualquier orden.
- Paginado o "cargar más". Hoy trae todos los productos de una vez, y con las listas de 15 proveedores son miles.
- **Tarjetas:** suman código, N° de parte y ubicación a lo que ya muestran.
- **En rojo:** sin stock o solo de catálogo. Se ven en los resultados (para saber que existen) pero
  **no se pueden agregar**, salvo que lo fuerce el dueño (ver abajo). La API de ventas ya rechaza
  `soloCatalogo`; tiene que rechazar también vender más de lo que hay para empresas con el módulo.
- **Forzar la venta (lo decidió Natalia):** el sistema puede decir 0 y la pieza estar en el estante
  (alguien no cargó una compra). Un usuario **dueño** (`OWNER`) puede agregar igual un producto en rojo
  que esté en Stock: el Punto de venta pide confirmar ("El sistema dice que no hay stock. ¿Venderlo igual?"),
  y antes de la venta se registra un movimiento `CORRECCION` que lleva el stock a lo necesario, con
  detalle "Corregido al vender" y quién lo hizo. Así el stock nunca queda negativo y el error queda a la
  vista en los movimientos. Los empleados no pueden forzar. Los `soloCatalogo` no se fuerzan: primero
  hay que pasarlos a Stock.
- **El escáner de código de barras tiene que seguir funcionando igual.** Hoy busca en la lista
  cargada; con la búsqueda en el servidor necesita una consulta exacta por código (principal o alternativo).
- *Decisión de Claude:* la búsqueda mejorada es para **todas** las empresas (es un arreglo, no algo
  propio de Charito). Lo rojo, las variantes y el despiece en la búsqueda van solo con el módulo.

### Servicio técnico

*Decisión de Claude:* al cargar repuestos en una orden, el buscador muestra lo mismo que el Punto de
venta: variantes agrupadas, "Vender primero" y rojo. Los repuestos en rojo se pueden presupuestar marcados
"a pedir al proveedor" (como ya permite el spec del 24/11) y no descuentan stock. El resto del flujo de
órdenes (cuándo se descuenta y se devuelve) no cambia; solo registra sus movimientos.

## 5. Catálogo para clientes (etapa 1: PDF con fotos)

- La pantalla **Catálogo** pasa a ser "lo que le muestro a mis clientes". Ahí Charito **busca** y
  **agrega o cambia fotos**. Nada más: precios, nombres y proveedores se manejan desde Stock y listas.
  Se van "Agregar a Stock" y "Cargar stock" de esta pantalla (eso ahora se hace desde Stock, donde
  también aparecen los de catálogo).
- **PDF en formato tarjetas:** foto, nombre, código, precio en efectivo y precio con tarjeta (los mismos
  de hoy, `gruposParaExportar`), agrupado por categoría. Sin costos, sin proveedores, sin cantidades.
- Cada producto dice **"Disponible"** o **"A pedido"** (*decisión de Claude: al cliente le sirve saber si se
  lo lleva hoy; la cantidad es interna*).
- **Variantes:** una tarjeta por repuesto madre, con el precio de la variante disponible más barata
  (si ninguna tiene stock, la más barata y "A pedido").
- **Entran todos los productos activos** (los de Stock y los de catálogo) y Charito elige qué mandar con
  los filtros de la pantalla: búsqueda, categoría, proveedor, "Solo lo que tengo" (lo decidió Natalia). No
  hay marca de "mostrar en catálogo"; se puede sumar más adelante si hace falta.
- Respeta los filtros de la pantalla, como hoy. *Decisión de Claude:* si el filtro deja más de 300
  productos, pide achicarlo antes de armar el PDF con fotos (un PDF de miles de fotos no se puede mandar
  por WhatsApp). El Excel sigue sin fotos y sin límite.
- Sin foto: el PDF muestra un recuadro neutro con el nombre.

## 6. Despiece

**Qué es:** para cada modelo de máquina (tenga Charito esa máquina o no), la lista de piezas que lleva,
para encontrar rápido el repuesto que piden.

**Modelo:**
- `Despiece`: `empresaId`, `marca`, `modelo`, `productoId?` (la máquina, si se vende en el local),
  `imagenUrl?` (dibujo de la máquina desarmada), `notas?`. Único por `(empresaId, marca, modelo)`.
- `DespieceItem`: `despieceId`, `posicion?` (texto, el número del dibujo), `productoId?`, `descripcion`,
  `cantidad`, `nota?`, `orden`.
- *Decisión de Claude:* un renglón puede no tener producto vinculado (pieza que Charito todavía no tiene
  cargada). Se muestra como "No está en Stock" y se puede vincular después.

**Pantallas (nueva pestaña "Despieces" en Productos, solo con el módulo):**
- Lista de despieces con buscador por marca y modelo.
- Ficha: el dibujo (si tiene) al lado de la lista. Cada renglón muestra posición, pieza, cantidad, y
  del producto vinculado su stock (en rojo si no hay), precio y ubicación. Si el producto tiene
  variantes, muestra las del grupo.
- Carga: agregar renglones uno por uno buscando el repuesto en Stock (con la búsqueda de siempre),
  editar, reordenar y borrar. Subir o cambiar el dibujo.
- Botón en cada renglón para **agregar a la venta** (abre el Punto de venta con ese producto).

**Búsqueda:** `filtroBusquedaProducto` encuentra un producto también si está en un despiece cuyo
modelo coincide (*decisión de Claude*: así "ms 250" encuentra sus piezas aunque nadie haya llenado
"compatibles"). Solo con el módulo.

---

## Migración

- Nuevos modelos: `MovimientoStock`, `RepuestoGrupo`, `Despiece`, `DespieceItem`.
- `Producto`: `grupoId?`, `varianteTipo?`, índice `(empresaId, grupoId)`.
- Todo opcional o con default: los productos existentes quedan como hoy (sin grupo, sin variantes).
- Ninguna migración borra datos.

## Orden sugerido

1. Movimientos (modelo + registro en cada lugar), porque todo lo demás lo muestra.
2. Stock: mostrar todo, rojo, columnas, ⚙.
3. Variantes (incluye la opción en la importación).
4. Punto de venta: búsqueda en el servidor, tarjetas, rojo, escáner.
5. Catálogo: pantalla de clientes y PDF con fotos.
6. Despiece.

## Queda a criterio de quien lo construya

- Nombres exactos de tablas, campos y endpoints, siguiendo el estilo del repo.
- Diseño visual de las pantallas, siguiendo los componentes que ya existen.
- Cómo se embeben las fotos en el PDF (la librería que ya usa `lib/catalogo-descarga.ts`).
- Tamaño de página de las búsquedas.

## Pruebas

- Unitarias (`node --test`) para: la regla "el más barato primero", el estado rojo, el precio del madre
  en el catálogo, y que cada cambio de stock deje su movimiento.
- Que una empresa **sin** el módulo no vea nada nuevo (pantallas, pestañas, APIs con 403) y que su Punto
  de venta, Stock e importación sigan como hoy, salvo la búsqueda mejorada.
