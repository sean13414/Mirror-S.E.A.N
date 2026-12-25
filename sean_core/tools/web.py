"""Free web search and SSRF-safe webpage text extraction tools."""

import asyncio
import ipaddress
import socket
from collections.abc import Callable
from typing import Any
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup
from ddgs import DDGS
from pydantic import BaseModel, Field

from sean_core.tools.base import ToolDefinition, ToolExecutionError

SearchFn = Callable[[str, int], list[dict[str, Any]]]


class WebSearchArgs(BaseModel):
    """Arguments for free web search."""

    query: str = Field(min_length=2, max_length=200)
    max_results: int = Field(default=5, ge=1, le=8)


class FetchWebpageArgs(BaseModel):
    """Arguments for fetching readable text from a public HTTP/HTTPS webpage."""

    url: str = Field(min_length=8, max_length=500)
    max_chars: int = Field(default=2500, ge=200, le=6000)


def _default_ddg_search(query: str, max_results: int) -> list[dict[str, Any]]:
    with DDGS() as ddgs:
        return list(ddgs.text(query, max_results=max_results))


def _validate_public_http_url(raw_url: str, *, resolve_dns: bool = True) -> str:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in {"http", "https"}:
        raise ToolExecutionError("Only http:// and https:// URLs are allowed.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ToolExecutionError("URL must include a valid hostname.")
    if host in {"localhost", "localhost.localdomain"}:
        raise ToolExecutionError("Access to localhost addresses is blocked.")

    try:
        ip = ipaddress.ip_address(host)
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
        ):
            raise ToolExecutionError("Access to private or loopback IP addresses is blocked.")
        return parsed.geturl()
    except ValueError:
        pass

    if resolve_dns:
        try:
            infos = socket.getaddrinfo(host, None)
        except OSError:
            return parsed.geturl()
        for info in infos:
            addr_str = info[4][0].split("%")[0]
            try:
                resolved_ip = ipaddress.ip_address(addr_str)
            except ValueError:
                continue
            if (
                resolved_ip.is_private
                or resolved_ip.is_loopback
                or resolved_ip.is_link_local
                or resolved_ip.is_reserved
                or resolved_ip.is_multicast
            ):
                raise ToolExecutionError(
                    f"Hostname '{host}' resolves to a private/loopback address, which is blocked."
                )

    return parsed.geturl()


def make_web_search_tool(search_fn: SearchFn | None = None) -> ToolDefinition:
    """Create the free `web_search` tool backed by DuckDuckGo (`ddgs`)."""
    active_search = search_fn or _default_ddg_search

    async def _search(args: WebSearchArgs) -> str:
        try:
            results = await asyncio.to_thread(active_search, args.query, args.max_results)
        except Exception as exc:
            raise ToolExecutionError(f"Web search failed: {exc}") from exc

        if not results:
            return f"No web search results found for '{args.query}'."

        lines: list[str] = []
        for idx, item in enumerate(results[: args.max_results], start=1):
            title = str(item.get("title", "Untitled")).strip()
            href = str(item.get("href") or item.get("url") or "").strip()
            body = str(item.get("body") or item.get("snippet") or "").strip()
            lines.append(f"{idx}. {title}\n   URL: {href}\n   Snippet: {body}")
        return "\n".join(lines)

    return ToolDefinition(
        name="web_search",
        description="Search the public web for up-to-date facts, docs, or recent information.",
        args_schema=WebSearchArgs,
        handler=_search,
        permission="read_only",
    )


def make_fetch_webpage_tool(
    *,
    transport: httpx.AsyncBaseTransport | None = None,
    resolve_dns: bool = True,
) -> ToolDefinition:
    """Create an SSRF-safe `fetch_webpage` tool that extracts clean readable text."""

    async def _fetch(args: FetchWebpageArgs) -> str:
        safe_url = _validate_public_http_url(args.url, resolve_dns=resolve_dns)
        try:
            async with httpx.AsyncClient(
                follow_redirects=True,
                timeout=10.0,
                transport=transport,
                headers={"User-Agent": "SEAN-Assistant/0.4"},
            ) as client:
                response = await client.get(safe_url)
                response.raise_for_status()
        except httpx.HTTPError as exc:
            raise ToolExecutionError(f"Failed to fetch webpage: {exc}") from exc

        soup = BeautifulSoup(response.text, "html.parser")
        for tag in soup(["script", "style", "noscript", "nav", "footer", "header"]):
            tag.decompose()
        text = " ".join(soup.get_text(separator=" ", strip=True).split())
        if not text:
            return "Webpage returned no readable text."
        if len(text) > args.max_chars:
            return text[: args.max_chars] + "... [truncated]"
        return text

    return ToolDefinition(
        name="fetch_webpage",
        description="Fetch readable plain text from a public http/https webpage URL.",
        args_schema=FetchWebpageArgs,
        handler=_fetch,
        permission="read_only",
    )
