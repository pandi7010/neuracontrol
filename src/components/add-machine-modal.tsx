"use client";

import React, { useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  KeyRevealPanel,
  type IssuedCredentialResult,
} from "@/components/key-reveal-panel";

export function AddMachineModal({
  onRegistered,
}: {
  onRegistered: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [factoryName, setFactoryName] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<IssuedCredentialResult | null>(null);

  const resetAndClose = () => {
    setOpen(false);
    setTimeout(() => {
      setName("");
      setFactoryName("");
      setLocation("");
      setError(null);
      setIssued(null);
    }, 150);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("PC / Machine Name is required.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/machines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          factory_name: factoryName.trim() || null,
          location: location.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to register machine.");
        return;
      }
      setIssued(json as IssuedCredentialResult);
      onRegistered();
    } catch {
      setError("Network error while registering machine.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} size="sm">
        <Plus className="h-4 w-4" />
        Add Machine
      </Button>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) resetAndClose();
          else setOpen(true);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-blue-600" />
              {issued ? "Machine Registered — Save Credentials" : "Register Industrial Machine"}
            </DialogTitle>
            <DialogDescription>
              {issued
                ? "Configure your sorting machine PC with the unique Machine ID and one-time API key below."
                : "Create a unique Machine ID and cryptographically secure API key for a cashew sorting PC."}
            </DialogDescription>
          </DialogHeader>

          {issued ? (
            <KeyRevealPanel issued={issued} onDone={resetAndClose} />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PC / Machine Name <span className="text-red-500">*</span>
                </label>
                <Input
                  required
                  placeholder="CASHEW-SORTER-001"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Example: CASHEW-SORTER-001
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Factory Name <span className="text-slate-400">(optional)</span>
                </label>
                <Input
                  placeholder="Kollam Processing Unit 1"
                  value={factoryName}
                  onChange={(e) => setFactoryName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Location <span className="text-slate-400">(optional)</span>
                </label>
                <Input
                  placeholder="Floor 2 — Grading Bay B"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={resetAndClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  <KeyRound className="h-3.5 w-3.5" />
                  {submitting ? "Generating..." : "Generate API Key"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
