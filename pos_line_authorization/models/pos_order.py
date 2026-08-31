# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
import logging

from odoo import api, fields, models, Command

_logger = logging.getLogger(__name__)

# Prefijo en todo lo que escribe el módulo, para poder filtrarlo en un log
# de Odoo, que es mucho ruido: grep pos_line_authorization.
_PREFIJO = "[pos_line_authorization]"

# Largo máximo de cada campo de texto que aceptamos del TPV. Lo que no esté
# aquí se descarta: esto viene del navegador y no es de fiar.
_LARGOS = {
    "product_name": 200,
    "motivo_texto": 200,
    "mesa": 64,
    "pla_uid": 64,
}


class PosOrder(models.Model):
    _inherit = "pos.order"

    pla_borrado_ids = fields.One2many(
        "pos.line.authorization.borrado.log", "pos_order_id", string="Líneas borradas")
    pla_cambio_ids = fields.One2many(
        "pos.line.authorization.cambio.log", "pos_order_id", string="Cambios de precio")
    pla_invitacion_ids = fields.One2many(
        "pos.line.authorization.invitacion.log", "pos_order_id", string="Invitaciones")

    # Almacenados a propósito: sin store=True no se puede filtrar "pedidos con
    # borrados" ni "pedidos con invitaciones" desde la vista de búsqueda, que
    # es justo la pregunta que se hace al revisar una sesión que no cuadra.
    pla_borrado_count = fields.Integer(
        string="Nº de borrados", compute="_compute_pla_contadores", store=True)
    pla_cambio_count = fields.Integer(
        string="Nº de cambios", compute="_compute_pla_contadores", store=True)
    pla_invitacion_count = fields.Integer(
        string="Nº de invitaciones", compute="_compute_pla_contadores", store=True)
    pla_invitacion_total = fields.Float(
        string="Importe invitado", compute="_compute_pla_contadores", store=True)

    @api.depends("pla_borrado_ids", "pla_cambio_ids",
                 "pla_invitacion_ids", "pla_invitacion_ids.importe")
    def _compute_pla_contadores(self):
        for order in self:
            order.pla_borrado_count = len(order.pla_borrado_ids)
            order.pla_cambio_count = len(order.pla_cambio_ids)
            order.pla_invitacion_count = len(order.pla_invitacion_ids)
            order.pla_invitacion_total = sum(order.pla_invitacion_ids.mapped("importe"))

    # Qué trae el TPV, dónde se guarda y con qué saneador. Añadir un control
    # nuevo es añadir una línea aquí.
    _PLA_VOLCADOS = (
        ("pla_borrados", "pla_borrado_ids", "_pla_vals_borrado"),
        ("pla_cambios", "pla_cambio_ids", "_pla_vals_cambio"),
        ("pla_invitaciones", "pla_invitacion_ids", "_pla_vals_invitacion"),
    )

    @api.model
    def _process_order(self, order, draft, existing_order):
        """Vuelca lo que trae el pedido del TPV, sin duplicar.

        Se hace aquí y no en _order_fields por un motivo concreto. En un
        restaurante el mismo pedido se sincroniza varias veces: al mandarlo a
        cocina viaja como borrador, y al cobrar vuelve. _process_order crea la
        primera vez y **escribe** las siguientes (línea 151 de point_of_sale).
        Devolver comandos (0, 0, vals) desde _order_fields los añadiría otra
        vez en cada escritura, y el informe acabaría contando cada operación
        tantas veces como se haya sincronizado el pedido.

        Con el pla_uid que genera el TPV, volcar es idempotente: se pueden
        mandar los mismos apuntes mil veces y solo se guardan una.
        """
        datos = order.get("data") or {}
        pendiente = {clave: datos.get(clave) or [] for clave, _c, _s in self._PLA_VOLCADOS}
        order_id = super()._process_order(order, draft, existing_order)

        # Política de fallo: el volcado está en el camino del cobro, así que
        # NUNCA puede propagar. Si esto lanzara, _process_order no devolvería
        # el pedido, el TPV no podría sincronizar y la caja no cerraría. Se
        # pierde el registro de auditoría, que es malo, pero un registro no
        # vale una caja bloqueada. Queda en el log con contexto suficiente
        # para reconstruirlo a mano si hiciera falta.
        if order_id and any(pendiente.values()):
            pedido = self.browse(order_id)
            try:
                pedido._pla_volcar(pendiente)
            except Exception:  # noqa: BLE001 - ver el comentario de arriba
                _logger.exception(
                    "%s no se han podido guardar los apuntes del pedido. El "
                    "pedido SÍ se ha guardado; lo que falta es su auditoría. "
                    "%s Apuntes: %s",
                    _PREFIJO, pedido._pla_contexto(), pendiente)
        return order_id

    def _pla_volcar(self, pendiente):
        """Guarda los apuntes del TPV en el pedido, sin repetir.

        Todo en sudo: el registro tiene que quedar sí o sí, y quien sincroniza
        es un usuario del TPV que no tiene por qué poder leer ni escribir los
        registros. Los valores vienen saneados de los _pla_vals_*.
        """
        self.ensure_one()
        pedido = self.sudo()
        escrituras = {}

        for clave, campo, saneador in self._PLA_VOLCADOS:
            brutos = pendiente.get(clave) or []
            if not isinstance(brutos, (list, tuple)):
                continue

            vistos = set(pedido[campo].mapped("pla_uid"))
            comandos = []
            for bruto in brutos:
                vals = getattr(self, saneador)(bruto)
                if not vals:
                    continue
                uid = vals.get("pla_uid")
                if uid and uid in vistos:
                    continue
                if uid:
                    vistos.add(uid)
                comandos.append(Command.create(vals))

            if comandos:
                escrituras[campo] = comandos

        if escrituras:
            # Se escribe desde el PEDIDO, no con log.create(), y no es un
            # capricho: creando los registros por el otro lado, los contadores
            # almacenados se quedan a cero aunque el one2many ya tenga líneas,
            # y con ellos se van al garete las pestañas y los filtros.
            pedido.write(escrituras)

    # -- Saneadores ----------------------------------------------------------

    def _pla_comun(self, bruto):
        """Los campos que comparten los tres registros."""
        return {
            "product_id": self._pla_id(bruto.get("product_id")),
            "qty": float(bruto.get("qty") or 0.0),
            "empleado_id": self._pla_id(bruto.get("empleado_id")),
            "autorizado_por_id": self._pla_id(bruto.get("autorizado_por_id")),
            "fecha": self._pla_fecha(bruto.get("fecha")),
        }

    def _pla_textos(self, bruto, vals, campos):
        for campo in campos:
            vals[campo] = (bruto.get(campo) or "")[: _LARGOS[campo]]
        return vals

    def _pla_vals_borrado(self, bruto):
        if not isinstance(bruto, dict):
            return None
        try:
            vals = self._pla_comun(bruto)
            vals.update({
                "price_unit": float(bruto.get("price_unit") or 0.0),
                "importe": float(bruto.get("importe") or 0.0),
                "motivo_id": self._pla_id(bruto.get("motivo_id")),
            })
            self._pla_textos(bruto, vals, ("product_name", "motivo_texto", "mesa", "pla_uid"))
        except (TypeError, ValueError):
            return self._pla_descartar("borrado", bruto)
        return vals

    def _pla_vals_cambio(self, bruto):
        if not isinstance(bruto, dict):
            return None
        # Los tipos válidos se leen del propio campo, no de una lista escrita
        # aquí: así un módulo puente que añada el suyo con selection_add queda
        # aceptado sin tocar este validador. Escrita a mano, la lista se
        # quedaría corta en silencio y el apunte se descartaría sin más.
        tipos = dict(self.env["pos.line.authorization.cambio.log"]._fields["tipo"].selection)
        if bruto.get("tipo") not in tipos:
            return self._pla_descartar("cambio", bruto)
        try:
            vals = self._pla_comun(bruto)
            vals.update({
                "tipo": bruto["tipo"],
                "valor_anterior": float(bruto.get("valor_anterior") or 0.0),
                "valor_nuevo": float(bruto.get("valor_nuevo") or 0.0),
                "impacto": float(bruto.get("impacto") or 0.0),
                "motivo_id": self._pla_id(bruto.get("motivo_id")),
            })
            self._pla_textos(bruto, vals, ("product_name", "motivo_texto", "mesa", "pla_uid"))
        except (TypeError, ValueError):
            return self._pla_descartar("cambio", bruto)
        return vals

    def _pla_vals_invitacion(self, bruto):
        if not isinstance(bruto, dict):
            return None
        try:
            vals = self._pla_comun(bruto)
            vals.update({
                "price_unit": float(bruto.get("price_unit") or 0.0),
                "importe": float(bruto.get("importe") or 0.0),
                "motivo_id": self._pla_id(bruto.get("motivo_id")),
            })
            self._pla_textos(bruto, vals, ("product_name", "motivo_texto", "mesa", "pla_uid"))
        except (TypeError, ValueError):
            return self._pla_descartar("invitacion", bruto)
        return vals

    @api.model
    def _pla_descartar(self, que, bruto):
        """Un apunte corrupto se tira, pero no tumba el pedido.

        Un pedido ya cobrado tiene que poder sincronizarse aunque el navegador
        haya mandado basura en uno de los apuntes.
        """
        _logger.warning(
            "%s apunte de %s descartado por formato inválido. %s Apunte: %s",
            _PREFIJO, que, self._pla_contexto(), bruto)
        return None

    def _pla_contexto(self):
        """Quién, dónde y cuándo, para poder reconstruir qué pasó.

        Un error de este módulo se descubre casi siempre días después y sin el
        TPV delante. Sin sesión, pedido y empleado en la línea del log no hay
        forma de saber a qué servicio pertenece.
        """
        try:
            pedido = self[:1]
            if not pedido:
                return "(sin pedido)"
            return (
                "Pedido %s (id %s) · sesión %s · TPV %s · cajero %s"
                % (
                    pedido.name or "sin nombre",
                    pedido.id,
                    pedido.session_id.name or pedido.session_id.id,
                    pedido.config_id.name,
                    pedido.employee_id.name or pedido.user_id.name or "?",
                )
            )
        except Exception:  # noqa: BLE001 - el log nunca puede tumbar el cobro
            return "(contexto no disponible)"

    @api.model
    def _pla_id(self, valor):
        try:
            entero = int(valor)
        except (TypeError, ValueError):
            return False
        return entero if entero > 0 else False

    @api.model
    def _pla_fecha(self, valor):
        """El TPV manda 'YYYY-MM-DD HH:MM:SS' en UTC. Si viene mal, ahora."""
        if not valor:
            return fields.Datetime.now()
        try:
            return fields.Datetime.to_datetime(valor)
        except (TypeError, ValueError):
            return fields.Datetime.now()
