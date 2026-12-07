"use client";

import { QrCode20Regular } from "@fluentui/react-icons";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CopyButton } from "./entity-controls";

export function AccountQrDialog({ address }: { address: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon-sm" aria-label="Show account QR code">
          <QrCode20Regular />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Account QR code</DialogTitle>
          <DialogDescription>
            Scan this code to read the Stellar account address.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-center">
          <QRCodeSVG
            value={address}
            size={224}
            level="M"
            marginSize={4}
            title="Stellar account address QR code"
          />
        </div>
        <code className="break-all text-center text-xs">{address}</code>
        <DialogFooter>
          <CopyButton value={address} label="Copy address" />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
