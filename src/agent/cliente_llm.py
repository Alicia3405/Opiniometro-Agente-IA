"""Adaptador del modelo de lenguaje (Google Gemini) y doble de prueba sin red.

Mantiene una interfaz unificada (`completar` y `estructurado`) inspirada en
`patrones-agenticos/comun/cliente.py` y `patrones-agenticos/comun/pruebas.py`,
usando el SDK oficial `google-genai` para la ejecución real con Gemini y
`ClienteGuion` para pruebas reproducibles en `pytest` sin red ni cuota.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable, TypeVar

from pydantic import BaseModel

from src.agent.config import ConfigAgente
from src.agent.herramientas import Herramienta

T = TypeVar("T", bound=BaseModel)


class ErrorConfiguracionLLM(RuntimeError):
    """Falta configurar GEMINI_API_KEY o hubo un fallo de autenticación."""


@dataclass
class UsoTokens:
    """Acumulador de llamadas y tokens consumidos en la ejecución."""

    llamadas: int = 0
    tokens_entrada: int = 0
    tokens_salida: int = 0
    por_modelo: dict[str, int] = field(default_factory=dict)

    def registrar(self, modelo: str, entrada: int = 0, salida: int = 0) -> None:
        """Suma llamadas y tokens reportados por la API de Gemini o por ClienteGuion."""
        self.llamadas += 1
        self.tokens_entrada += int(entrada or 0)
        self.tokens_salida += int(salida or 0)
        self.por_modelo[modelo] = self.por_modelo.get(modelo, 0) + 1

    def a_dict(self) -> dict[str, Any]:
        return {
            "llamadas": self.llamadas,
            "tokens_entrada": self.tokens_entrada,
            "tokens_salida": self.tokens_salida,
            "por_modelo": dict(self.por_modelo),
        }


@dataclass
class LlamadaHerramienta:
    """Representa una petición de Tool Use emitida por el modelo."""

    id: str
    nombre: str
    argumentos: dict[str, Any]

    def a_dict(self) -> dict[str, Any]:
        return {"id": self.id, "nombre": self.nombre, "argumentos": self.argumentos}


@dataclass
class RespuestaModelo:
    """Respuesta normalizada de una llamada de chat/tool-use."""

    texto: str = ""
    llamadas: list[LlamadaHerramienta] = field(default_factory=list)
    pensamiento: str = ""
    raw_content_dict: dict[str, Any] | None = None  # Preserva parts originales serializables en JSON


class ClienteGemini:
    """Cliente real sobre el SDK oficial `google-genai`."""

    def __init__(self, config: ConfigAgente) -> None:
        self.config = config
        self.uso = UsoTokens()
        self._client: Any = None

    def _asegurar_cliente(self) -> Any:
        """Inicializa de forma perezosa el cliente google-genai con timeout HTTP acotado."""
        if self._client is not None:
            return self._client
        if not self.config.api_key:
            # Falla con un mensaje accionable si el archivo .env no tiene GEMINI_API_KEY
            raise ErrorConfiguracionLLM(
                "No se encontró GEMINI_API_KEY. Copia .env.example como .env en la raíz del proyecto "
                "y pega tu clave de Google AI Studio (https://aistudio.google.com/apikey)."
            )
        from google import genai
        from google.genai import types

        # Timeout de 22s por petición para evitar bloqueos largos del servidor de Google
        self._client = genai.Client(
            api_key=self.config.api_key,
            http_options=types.HttpOptions(timeout=22_000),
        )
        return self._client

    @staticmethod
    def _a_contents(mensajes: str | list[dict[str, Any]]) -> list[Any]:
        """Traduce nuestro historial interno serializable a objetos `types.Content` de Gemini."""
        from google.genai import types

        if isinstance(mensajes, str):
            return [types.Content(role="user", parts=[types.Part.from_text(text=mensajes)])]

        contents: list[Any] = []
        for msg in mensajes:
            rol = msg.get("role", "user")
            # Si viene el turno crudo guardado del modelo (incluye thought_signature de Gemini 3.x),
            # se restaura intacto para que la API acepte la continuación tras herramientas o HITL.
            if msg.get("raw_content_dict") is not None:
                contents.append(types.Content.model_validate(msg["raw_content_dict"]))
                continue

            parts: list[Any] = []
            if "text" in msg and msg["text"]:
                parts.append(types.Part.from_text(text=str(msg["text"])))
            # Convierte peticiones de herramientas previas a Part.from_function_call
            for ll in msg.get("llamadas", []):
                parts.append(
                    types.Part.from_function_call(
                        name=ll["nombre"],
                        args=ll.get("argumentos", {}),
                    )
                )
            # Convierte observaciones/resultados de herramientas a Part.from_function_response
            for res in msg.get("tool_results", []):
                contenido_str = res["content"]
                try:
                    parsed = json.loads(contenido_str)
                    payload = parsed if isinstance(parsed, dict) else {"result": parsed}
                except Exception:
                    payload = {"result": contenido_str}
                if res.get("is_error"):
                    payload = {"error": contenido_str}
                parts.append(
                    types.Part.from_function_response(
                        name=res["nombre"],
                        response=payload,
                    )
                )
            if not parts:
                parts.append(types.Part.from_text(text=str(msg.get("content", ""))))
            contents.append(types.Content(role=rol, parts=parts))
        return contents

    @staticmethod
    def _a_tools_gemini(herramientas: list[Herramienta] | None) -> list[Any] | None:
        """Convierte las definiciones JSON de Herramienta al formato Tool de google-genai."""
        if not herramientas:
            return None
        from google.genai import types

        declaraciones = [
            types.FunctionDeclaration(
                name=h.nombre,
                description=h.descripcion,
                parameters_json_schema=h.esquema_json(),
            )
            for h in herramientas
        ]
        return [types.Tool(function_declarations=declaraciones)]

    def _generar_con_respaldo(
        self,
        cliente: Any,
        modelo_inicial: str,
        contents: list[Any],
        config_genai: Any,
    ) -> tuple[Any, str]:
        """Ejecuta generate_content con timeout acotado y respaldo ante 503, 429 o timeouts."""
        candidatos = [modelo_inicial]
        for respaldo in (self.config.modelo_rapido, self.config.modelo, "gemini-flash-latest"):
            if respaldo and respaldo not in candidatos:
                candidatos.append(respaldo)

        ultimo_error: Exception | None = None
        for idx, modelo_actual in enumerate(candidatos[:3]):
            try:
                resp = cliente.models.generate_content(
                    model=modelo_actual,
                    contents=contents,
                    config=config_genai,
                )
                return resp, modelo_actual
            except Exception as exc:
                ultimo_error = exc
                msg = str(exc).upper()
                nombre_exc = type(exc).__name__.upper()
                es_transitorio = any(
                    cod in msg or cod in nombre_exc
                    for cod in (
                        "503",
                        "UNAVAILABLE",
                        "429",
                        "RESOURCE_EXHAUSTED",
                        "504",
                        "DEADLINE_EXCEEDED",
                        "TIMEOUT",
                        "TIMED OUT",
                    )
                )
                if not es_transitorio or idx >= 2:
                    raise
                time.sleep(0.5)
        if ultimo_error is not None:  # pragma: no cover
            raise ultimo_error
        raise RuntimeError("No se pudo obtener respuesta de ningún modelo Gemini.")  # pragma: no cover

    def completar(
        self,
        mensajes: str | list[dict[str, Any]],
        *,
        sistema: str | None = None,
        herramientas: list[Herramienta] | None = None,
        modelo: str | None = None,
    ) -> RespuestaModelo:
        from google.genai import types

        cliente = self._asegurar_cliente()
        modelo_real = modelo or self.config.modelo
        cfg_kwargs: dict[str, Any] = {"temperature": 0.2}
        if sistema:
            cfg_kwargs["system_instruction"] = sistema
        tools = self._a_tools_gemini(herramientas)
        if tools:
            cfg_kwargs["tools"] = tools

        resp, modelo_usado = self._generar_con_respaldo(
            cliente,
            modelo_real,
            self._a_contents(mensajes),
            types.GenerateContentConfig(**cfg_kwargs),
        )

        usage = getattr(resp, "usage_metadata", None)
        self.uso.registrar(
            modelo_usado,
            getattr(usage, "prompt_token_count", 0) or 0,
            getattr(usage, "candidates_token_count", 0) or 0,
        )

        llamadas: list[LlamadaHerramienta] = []
        textos: list[str] = []
        pensamientos: list[str] = []

        raw_content_dict: dict[str, Any] | None = None
        if getattr(resp, "candidates", None):
            raw_content = resp.candidates[0].content
            if raw_content is not None and hasattr(raw_content, "model_dump"):
                raw_content_dict = raw_content.model_dump(mode="json", exclude_none=True)
            if raw_content and getattr(raw_content, "parts", None):
                for part in raw_content.parts:
                    if getattr(part, "thought", False) and getattr(part, "text", None):
                        pensamientos.append(part.text)
                    elif getattr(part, "text", None):
                        textos.append(part.text)
                    elif getattr(part, "function_call", None):
                        fc = part.function_call
                        llamadas.append(
                            LlamadaHerramienta(
                                id=getattr(fc, "id", None) or f"call_{uuid.uuid4().hex[:8]}",
                                nombre=fc.name,
                                argumentos=dict(fc.args or {}),
                            )
                        )

        return RespuestaModelo(
            texto="\n".join(textos).strip(),
            llamadas=llamadas,
            pensamiento="\n".join(pensamientos).strip(),
            raw_content_dict=raw_content_dict,
        )

    def estructurado(
        self,
        esquema: type[T],
        mensajes: str | list[dict[str, Any]],
        *,
        sistema: str | None = None,
        modelo: str | None = None,
    ) -> T:
        from google.genai import types

        cliente = self._asegurar_cliente()
        modelo_real = modelo or self.config.modelo_rapido
        cfg = types.GenerateContentConfig(
            system_instruction=sistema,
            response_mime_type="application/json",
            response_schema=esquema,
            temperature=0.0,
        )
        resp, modelo_usado = self._generar_con_respaldo(
            cliente,
            modelo_real,
            self._a_contents(mensajes),
            cfg,
        )

        usage = getattr(resp, "usage_metadata", None)
        self.uso.registrar(
            modelo_usado,
            getattr(usage, "prompt_token_count", 0) or 0,
            getattr(usage, "candidates_token_count", 0) or 0,
        )

        parsed = getattr(resp, "parsed", None)
        if isinstance(parsed, esquema):
            return parsed
        return esquema.model_validate_json(resp.text)


# --------------------------------------------------------------------------- #
# Doble de prueba sin red (`ClienteGuion`, inspirado en patrones-agenticos)
# --------------------------------------------------------------------------- #

def guion_texto(texto: str, pensamiento: str = "") -> RespuestaModelo:
    """Crea una respuesta final simulada del modelo."""
    return RespuestaModelo(texto=texto, llamadas=[], pensamiento=pensamiento)


def guion_herramienta(
    nombre: str,
    argumentos: dict[str, Any],
    call_id: str | None = None,
    pensamiento: str = "",
) -> RespuestaModelo:
    """Crea una petición de herramienta simulada del modelo."""
    return RespuestaModelo(
        texto="",
        llamadas=[
            LlamadaHerramienta(
                id=call_id or f"call_{uuid.uuid4().hex[:8]}",
                nombre=nombre,
                argumentos=argumentos,
            )
        ],
        pensamiento=pensamiento,
    )


class ClienteGuion:
    """Imita a `ClienteGemini` devolviendo respuestas guionizadas para pytest sin red."""

    def __init__(
        self,
        respuestas: list[Any] | None = None,
        responder: Callable[[str, Any, dict[str, Any]], Any] | None = None,
        config: ConfigAgente | None = None,
    ) -> None:
        self._respuestas = list(respuestas or [])
        self._responder = responder
        self.config = config or ConfigAgente(api_key="test-key", modelo="gemini-test", modelo_rapido="gemini-test-fast")
        self.uso = UsoTokens()
        self.llamadas_realizadas: list[dict[str, Any]] = []

    def _siguiente(self, tipo: str, mensajes: Any, opciones: dict[str, Any]) -> Any:
        self.llamadas_realizadas.append({"tipo": tipo, "mensajes": mensajes, **opciones})
        self.uso.registrar(opciones.get("modelo") or self.config.modelo, 100, 40)
        if self._responder is not None:
            return self._responder(tipo, mensajes, opciones)
        if not self._respuestas:
            raise AssertionError("ClienteGuion se quedó sin respuestas preparadas.")
        return self._respuestas.pop(0)

    def completar(
        self,
        mensajes: str | list[dict[str, Any]],
        *,
        sistema: str | None = None,
        herramientas: list[Herramienta] | None = None,
        modelo: str | None = None,
    ) -> RespuestaModelo:
        return self._siguiente(
            "completar",
            mensajes,
            {"sistema": sistema, "herramientas": herramientas, "modelo": modelo},
        )

    def estructurado(
        self,
        esquema: type[T],
        mensajes: str | list[dict[str, Any]],
        *,
        sistema: str | None = None,
        modelo: str | None = None,
    ) -> T:
        resp = self._siguiente("estructurado", mensajes, {"esquema": esquema, "sistema": sistema, "modelo": modelo})
        return resp if isinstance(resp, esquema) else esquema.model_validate(resp)
