fn main() {
    // libwebrtc keeps Objective-C categories in a static library. Without -ObjC
    // the macOS linker drops them, and Room::connect throws an unrecognized selector.
    if std::env::var_os("CARGO_FEATURE_LIVEKIT").is_some()
        && std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos")
    {
        println!("cargo:rustc-link-arg-bins=-ObjC");
    }
}
