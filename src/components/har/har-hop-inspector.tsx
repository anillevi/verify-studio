"use client";

import React, { } from "react";
import {
  Check,
  Copy,
  FileCode2,
  Loader2,
  } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHar } from "@/components/har/har-context";

export function HarHopInspector() {
  const { copiedKey, copyText, decodedSamlMap, decodingSaml, handleDecodeSamlHop, report, selectedHop, selectedHopCurl } = useHar();
  if (!report) return null;
  return (
    <>
              {/* Dark Recessed Hop Inspector Terminal */}
              {selectedHop ? (
                <div className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[15px] font-semibold text-white">
                        Hop {selectedHop.index}: {selectedHop.label}
                      </h2>
                      <span className="font-mono text-xs text-[#9fb0cc] tabular-nums shrink-0">
                        HTTP {selectedHop.status} · {selectedHop.durationMs} ms
                      </span>
                    </div>
                    <div className="font-mono text-xs text-[#8ea0c2] break-all">
                      {selectedHop.method} {selectedHop.url}
                    </div>
                    {selectedHop.correlationId ? (
                      <div className="flex items-center justify-between gap-2 rounded bg-[#0b101c] border border-[#22304c] px-2.5 py-1.5 text-xs font-mono">
                        <span className="text-[#8ea0c2] truncate">
                          Correlation ID:{" "}
                          <span className="text-emerald-300">{selectedHop.correlationId}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText("corr", selectedHop.correlationId!)}
                          className="text-[#9fb0cc] hover:text-white cursor-pointer shrink-0"
                          aria-label="Copy correlation ID"
                        >
                          {copiedKey === "corr" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <Tabs defaultValue="params">
                    <TabsList className="bg-[#0b101c] border-[#22304c]">
                      <TabsTrigger value="params">Parameters</TabsTrigger>
                      <TabsTrigger value="headers">Headers</TabsTrigger>
                      <TabsTrigger value="body">Response</TabsTrigger>
                      <TabsTrigger value="curl">cURL</TabsTrigger>
                    </TabsList>

                    <TabsContent value="params" className="space-y-2.5">
                      {Object.keys(selectedHop.params).length === 0 ? (
                        selectedHop.requestBodyPreview ? (
                          <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-xs font-mono text-[#c9d6ed] overflow-x-auto max-h-[280px] whitespace-pre-wrap break-all">
                            <code>{selectedHop.requestBodyPreview}</code>
                          </pre>
                        ) : (
                          <p className="text-xs text-[#8ea0c2] py-3">
                            No query or form parameters captured on this hop.
                          </p>
                        )
                      ) : (
                        <div className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 font-mono text-xs space-y-1.5 max-h-[300px] overflow-y-auto">
                          {Object.entries(selectedHop.params).map(([k, v]) => (
                            <div key={k} className="flex flex-col gap-0.5">
                              <span className="text-blue-400">{k}</span>
                              <span className="text-[#c9d6ed] break-all">
                                {/password|secret|otp|totp|pin/i.test(k)
                                  ? "[REDACTED IN VIEW]"
                                  : v.length > 220
                                    ? `${v.slice(0, 220)}… (${v.length} chars)`
                                    : v}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {selectedHop.params.SAMLResponse || selectedHop.params.SAMLRequest ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={decodingSaml}
                          onClick={() => void handleDecodeSamlHop(selectedHop)}
                          data-testid="har-decode-saml"
                        >
                          {decodingSaml ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileCode2 className="h-3.5 w-3.5" />
                          )}
                          Decode SAML XML payload
                        </Button>
                      ) : null}

                      {decodedSamlMap[selectedHop.id] ? (
                        <pre data-testid="har-saml-xml" className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[260px] leading-relaxed">
                          <code>{decodedSamlMap[selectedHop.id]}</code>
                        </pre>
                      ) : null}
                    </TabsContent>

                    <TabsContent value="headers" className="space-y-2.5">
                      <div className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 font-mono text-xs space-y-2 max-h-[300px] overflow-y-auto">
                        <div className="text-blue-300 font-semibold">Response headers</div>
                        {Object.entries(selectedHop.responseHeaders).length === 0 ? (
                          <div className="text-[#8ea0c2]">None</div>
                        ) : (
                          Object.entries(selectedHop.responseHeaders).map(([k, v]) => (
                            <div key={k} className="break-all">
                              <span className="text-[#8ea0c2]">{k}: </span>
                              <span className="text-[#e6edf8]">{v}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </TabsContent>

                    <TabsContent value="body">
                      {decodedSamlMap[selectedHop.id] ? (
                        <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[300px] leading-relaxed">
                          <code>{decodedSamlMap[selectedHop.id]}</code>
                        </pre>
                      ) : selectedHop.responsePreview ? (
                        <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-xs font-mono text-[#c9d6ed] overflow-x-auto max-h-[300px] leading-relaxed whitespace-pre-wrap break-all">
                          <code>{selectedHop.responsePreview}</code>
                        </pre>
                      ) : (
                        <p className="text-xs text-[#8ea0c2] py-3">
                          No response body captured (common for HTTP 302 redirects).
                        </p>
                      )}
                    </TabsContent>

                    <TabsContent value="curl" className="relative">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="absolute right-2 top-2 h-7 text-xs"
                        onClick={() => void copyText("hopCurl", selectedHopCurl)}
                      >
                        {copiedKey === "hopCurl" ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedKey === "hopCurl" ? "Copied" : "Copy cURL"}
                      </Button>
                      <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 pr-24 text-xs font-mono text-[#c9d6ed] overflow-x-auto max-h-[300px] leading-relaxed">
                        <code>{selectedHopCurl}</code>
                      </pre>
                    </TabsContent>
                  </Tabs>
                </div>
              ) : null}
    </>
  );
}
