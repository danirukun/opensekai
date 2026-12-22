use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use sha2::{Digest, Sha256};
use x25519_dalek::{PublicKey, StaticSecret};

pub struct Identity {
    secret: StaticSecret,
    public: PublicKey,
}

impl Identity {
    pub fn generate() -> Self {
        let secret = StaticSecret::from(random32());
        let public = PublicKey::from(&secret);
        Self { secret, public }
    }

    pub fn public_bytes(&self) -> [u8; 32] {
        *self.public.as_bytes()
    }

    pub fn open_room_key(&self, wrapped: &[u8]) -> Option<[u8; 32]> {
        if wrapped.len() < 32 + 12 + 16 {
            return None;
        }
        let enc = PublicKey::from(<[u8; 32]>::try_from(&wrapped[..32]).ok()?);
        let nonce = &wrapped[32..44];
        let body = &wrapped[44..];
        let key = wrap_key(self.secret.diffie_hellman(&enc).as_bytes());
        let plain = Aes256Gcm::new((&key).into())
            .decrypt(Nonce::from_slice(nonce), body)
            .ok()?;
        <[u8; 32]>::try_from(plain.as_slice()).ok()
    }
}

pub fn random_room_key() -> [u8; 32] {
    random32()
}

pub fn wrap_room_key(group_key: &[u8; 32], recipient: &[u8; 32]) -> Vec<u8> {
    let eph = StaticSecret::from(random32());
    let enc = PublicKey::from(&eph);
    let shared = eph.diffie_hellman(&PublicKey::from(*recipient));
    let key = wrap_key(shared.as_bytes());
    let nonce = random12();
    let body = Aes256Gcm::new((&key).into())
        .encrypt(Nonce::from_slice(&nonce), group_key.as_slice())
        .expect("wrap");
    let mut out = Vec::with_capacity(32 + 12 + body.len());
    out.extend_from_slice(enc.as_bytes());
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&body);
    out
}

pub fn seal_pose(group_key: &[u8; 32], plain: &[u8]) -> Vec<u8> {
    let nonce = random12();
    let body = Aes256Gcm::new(group_key.into())
        .encrypt(Nonce::from_slice(&nonce), plain)
        .expect("seal pose");
    let mut out = Vec::with_capacity(12 + body.len());
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&body);
    out
}

pub fn open_pose(group_key: &[u8; 32], sealed: &[u8]) -> Option<Vec<u8>> {
    if sealed.len() < 12 + 16 {
        return None;
    }
    Aes256Gcm::new(group_key.into())
        .decrypt(Nonce::from_slice(&sealed[..12]), &sealed[12..])
        .ok()
}

/// Seals the model file of a guest for the host of the room. The key comes from the room key, apart from
/// the pose key. The participant ID is associated data, so the blob of one guest does not open as the blob
/// of another guest.
pub fn seal_avatar(group_key: &[u8; 32], participant_id: &str, plain: &[u8]) -> Vec<u8> {
    let nonce = random12();
    let body = Aes256Gcm::new((&avatar_key(group_key)).into())
        .encrypt(Nonce::from_slice(&nonce), Payload { msg: plain, aad: participant_id.as_bytes() })
        .expect("seal avatar");
    let mut out = Vec::with_capacity(12 + body.len());
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&body);
    out
}

pub fn open_avatar(group_key: &[u8; 32], participant_id: &str, sealed: &[u8]) -> Option<Vec<u8>> {
    if sealed.len() < 12 + 16 {
        return None;
    }
    Aes256Gcm::new((&avatar_key(group_key)).into())
        .decrypt(Nonce::from_slice(&sealed[..12]), Payload { msg: &sealed[12..], aad: participant_id.as_bytes() })
        .ok()
}

fn avatar_key(group_key: &[u8; 32]) -> [u8; 32] {
    hkdf32(group_key, b"sekai-avatar/1")
}

fn wrap_key(shared: &[u8]) -> [u8; 32] {
    hkdf32(shared, b"sekai-wrap/1")
}

fn hkdf32(ikm: &[u8], info: &[u8]) -> [u8; 32] {
    let prk = hmac_sha256(&[0u8; 32], ikm);
    let mut msg = Vec::with_capacity(info.len() + 1);
    msg.extend_from_slice(info);
    msg.push(1);
    hmac_sha256(&prk, &msg)
}

fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    let mut block = [0u8; 64];
    if key.len() > 64 {
        block[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5cu8; 64];
    for index in 0..64 {
        ipad[index] ^= block[index];
        opad[index] ^= block[index];
    }
    let mut inner = Sha256::new();
    inner.update(ipad);
    inner.update(message);
    let inner = inner.finalize();
    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner);
    outer.finalize().into()
}

fn random32() -> [u8; 32] {
    let mut bytes = [0u8; 32];
    openssl::rand::rand_bytes(&mut bytes).expect("rand");
    bytes
}

fn random12() -> [u8; 12] {
    let mut bytes = [0u8; 12];
    openssl::rand::rand_bytes(&mut bytes).expect("rand");
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_guest_opens_the_room_key_the_relay_cannot_read() {
        let host = Identity::generate();
        let guest = Identity::generate();
        let group = random_room_key();
        let wrapped = wrap_room_key(&group, &guest.public_bytes());
        assert_eq!(guest.open_room_key(&wrapped), Some(group));
        assert_ne!(host.open_room_key(&wrapped), Some(group));
        let pose = seal_pose(&group, b"{\"seq\":1}");
        assert_eq!(open_pose(&group, &pose).as_deref(), Some(&b"{\"seq\":1}"[..]));
        assert!(open_pose(&random_room_key(), &pose).is_none());
    }

    #[test]
    fn an_avatar_opens_only_with_the_room_key_and_the_id_of_its_guest() {
        let group = random_room_key();
        let sealed = seal_avatar(&group, "guest-a", b"glTF model");
        assert_eq!(sealed.len(), 12 + 10 + 16);
        assert_eq!(open_avatar(&group, "guest-a", &sealed).as_deref(), Some(&b"glTF model"[..]));
        // The relay cannot give this blob as the avatar of another guest.
        assert!(open_avatar(&group, "guest-b", &sealed).is_none());
        assert!(open_avatar(&random_room_key(), "guest-a", &sealed).is_none());
        // The avatar key is not the pose key.
        assert!(open_pose(&group, &sealed).is_none());
        let mut changed = sealed.clone();
        *changed.last_mut().unwrap() ^= 1;
        assert!(open_avatar(&group, "guest-a", &changed).is_none());
        assert!(open_avatar(&group, "guest-a", &sealed[..27]).is_none());
    }
}
