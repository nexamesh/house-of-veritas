import { useState } from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PhotoPicker } from "@/components/photo-picker"
import { apiFetch } from "@/lib/api-client"

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiFetch: vi.fn(),
}))

function image(name: string, type = "image/jpeg", size = 1024) {
  const file = new File(["x"], name, { type })
  Object.defineProperty(file, "size", { value: size })
  return file
}

function Harness({ initial = [], max }: { initial?: string[]; max?: number }) {
  const [photos, setPhotos] = useState<string[]>(initial)
  return (
    <>
      <PhotoPicker value={photos} onChange={setPhotos} max={max} />
      <output data-testid="value">{JSON.stringify(photos)}</output>
    </>
  )
}

const value = () => JSON.parse(screen.getByTestId("value").textContent ?? "[]") as string[]

describe("PhotoPicker", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset()
  })

  it("uploads several photos at once as asset-photos and appends their URLs", async () => {
    const user = userEvent.setup()
    let n = 0
    vi.mocked(apiFetch).mockImplementation(async () => ({
      success: true,
      file: { url: `/api/files/serve?id=${++n}` },
    }))
    render(<Harness initial={["/existing.jpg"]} />)

    await user.upload(screen.getByTestId("photo-picker-input"), [
      image("a.jpg"),
      image("b.png", "image/png"),
    ])

    await waitFor(() =>
      expect(value()).toEqual(["/existing.jpg", "/api/files/serve?id=1", "/api/files/serve?id=2"])
    )
    const form = vi.mocked(apiFetch).mock.calls[0][1]?.body as FormData
    expect(form.get("category")).toBe("asset-photos")
    expect(screen.getAllByTestId("photo-picker-item")).toHaveLength(3)
  })

  it("reports when a batch starts and finishes uploading", async () => {
    const user = userEvent.setup()
    let finish: (v: unknown) => void = () => {}
    vi.mocked(apiFetch).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)) as ReturnType<typeof apiFetch>
    )
    const onUploadingChange = vi.fn()
    render(<PhotoPicker value={[]} onChange={() => {}} onUploadingChange={onUploadingChange} />)

    await user.upload(screen.getByTestId("photo-picker-input"), image("a.jpg"))
    expect(onUploadingChange).toHaveBeenLastCalledWith(true)

    finish({ success: true, file: { url: "/api/files/serve?id=a" } })
    await waitFor(() => expect(onUploadingChange).toHaveBeenLastCalledWith(false))
  })

  it("ignores a batch that finishes after the picker closed", async () => {
    const user = userEvent.setup()
    let finish: (v: unknown) => void = () => {}
    vi.mocked(apiFetch).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)) as ReturnType<typeof apiFetch>
    )
    const onChange = vi.fn()
    const onUploadingChange = vi.fn()
    const { unmount } = render(
      <PhotoPicker value={[]} onChange={onChange} onUploadingChange={onUploadingChange} />
    )

    await user.upload(screen.getByTestId("photo-picker-input"), image("a.jpg"))
    unmount()
    finish({ success: true, file: { url: "/api/files/serve?id=late" } })
    await new Promise((r) => setTimeout(r, 0))

    expect(onChange).not.toHaveBeenCalled()
    expect(onUploadingChange).toHaveBeenCalledTimes(1)
  })

  it("ignores a batch that finishes after switching to another asset", async () => {
    const user = userEvent.setup()
    let finish: (v: unknown) => void = () => {}
    vi.mocked(apiFetch).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)) as ReturnType<typeof apiFetch>
    )
    const onChange = vi.fn()
    const { rerender } = render(<PhotoPicker value={[]} onChange={onChange} assetId="asset_a" />)

    await user.upload(screen.getByTestId("photo-picker-input"), image("a.jpg"))
    rerender(<PhotoPicker value={[]} onChange={onChange} assetId="asset_b" />)
    // The new asset's picker is usable straight away, not stuck waiting on asset A.
    expect(screen.getByTestId("photo-picker-input")).not.toBeDisabled()
    finish({ success: true, file: { url: "/api/files/serve?id=from-a" } })
    await new Promise((r) => setTimeout(r, 0))

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId("photo-picker-input")).not.toBeDisabled()
  })

  it("ignores a batch when the dialog closes and reopens on the same asset", async () => {
    // Pages key the picker per dialog session; closing bumps the key before the exit
    // animation ends, so the old instance unmounts and its upload is discarded.
    const user = userEvent.setup()
    let finish: (v: unknown) => void = () => {}
    vi.mocked(apiFetch).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)) as ReturnType<typeof apiFetch>
    )
    const onChange = vi.fn()
    const onUploadingChange = vi.fn()
    const { rerender } = render(
      <PhotoPicker
        key={1}
        value={[]}
        onChange={onChange}
        assetId="asset_a"
        onUploadingChange={onUploadingChange}
      />
    )

    await user.upload(screen.getByTestId("photo-picker-input"), image("a.jpg"))
    rerender(
      <PhotoPicker
        key={2}
        value={[]}
        onChange={onChange}
        assetId="asset_a"
        onUploadingChange={onUploadingChange}
      />
    )
    finish({ success: true, file: { url: "/api/files/serve?id=closed-session" } })
    await new Promise((r) => setTimeout(r, 0))

    expect(onChange).not.toHaveBeenCalled()
    expect(onUploadingChange).toHaveBeenCalledTimes(1)
  })

  it("rejects non-images and oversized files without uploading them", async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<Harness />)

    await user.upload(screen.getByTestId("photo-picker-input"), [
      image("notes.pdf", "application/pdf"),
      image("huge.jpg", "image/jpeg", 11 * 1024 * 1024),
    ])

    expect(apiFetch).not.toHaveBeenCalled()
    expect(screen.getByRole("alert")).toHaveTextContent("notes.pdf: only JPEG")
    expect(screen.getByRole("alert")).toHaveTextContent("huge.jpg: larger than 10MB")
    expect(value()).toEqual([])
  })

  it("uploads only as many photos as the limit allows", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch).mockResolvedValue({ success: true, file: { url: "/api/files/serve?id=x" } })
    render(<Harness initial={["/1.jpg"]} max={2} />)

    await user.upload(screen.getByTestId("photo-picker-input"), [image("a.jpg"), image("b.jpg")])

    await waitFor(() => expect(value()).toEqual(["/1.jpg", "/api/files/serve?id=x"]))
    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("alert")).toHaveTextContent("Only 1 more photo allowed")
    expect(screen.queryByTestId("photo-picker-input")).not.toBeInTheDocument()
  })

  it("keeps successful uploads and reports the ones that failed", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch)
      .mockResolvedValueOnce({ success: true, file: { url: "/api/files/serve?id=ok" } })
      .mockRejectedValueOnce(new Error("500"))
    render(<Harness />)

    await user.upload(screen.getByTestId("photo-picker-input"), [image("ok.jpg"), image("bad.jpg")])

    await waitFor(() => expect(value()).toEqual(["/api/files/serve?id=ok"]))
    expect(screen.getByRole("alert")).toHaveTextContent("bad.jpg: upload failed")
  })

  it("sets the cover and removes photos", async () => {
    const user = userEvent.setup()
    render(<Harness initial={["/a.jpg", "/b.jpg", "/c.jpg"]} />)

    await user.click(screen.getByRole("button", { name: "Make photo 3 the cover" }))
    expect(value()).toEqual(["/c.jpg", "/a.jpg", "/b.jpg"])

    await user.click(screen.getByRole("button", { name: "Remove photo 2" }))
    expect(value()).toEqual(["/c.jpg", "/b.jpg"])
  })
})
