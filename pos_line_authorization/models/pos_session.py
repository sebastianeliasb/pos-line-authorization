# -*- coding: utf-8 -*-
# Copyright (C) 2026 Sebastián Brupbacher Elías
# Licencia LGPL-3: https://www.gnu.org/licenses/lgpl-3.0
from odoo import models


class PosSession(models.Model):
    _inherit = "pos.session"

    def _pos_ui_models_to_load(self):
        """Carga el catalogo de motivos en el TPV.

        Solo si algun control lo va a usar: un punto de venta que ni invita ni
        pide motivo al borrar no necesita arrastrar la lista, y el arranque del
        TPV es justo donde no conviene anadir peso porque si.

        Se cargan los motivos de las dos categorias de una vez, y cada boton
        filtra la suya en el navegador. Son unas pocas filas: partir la carga en
        dos consultas por categoria seria mas codigo para ahorrar nada.
        """
        result = super()._pos_ui_models_to_load()
        config = self.config_id
        if config.pla_invitar_activo or config.pla_pin_motivo:
            result.append("pos.line.authorization.motivo")
        return result

    def _loader_params_pos_line_authorization_motivo(self):
        return {
            "search_params": {
                "domain": [("active", "=", True)],
                "fields": ["name", "sequence", "categoria"],
                "order": "categoria, sequence, name",
            },
        }

    def _get_pos_ui_pos_line_authorization_motivo(self, params):
        return self.env["pos.line.authorization.motivo"].search_read(**params["search_params"])
