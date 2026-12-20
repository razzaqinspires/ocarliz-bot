export class QueryBuilder {
  constructor(baseQuery = '') {
    this.base = String(baseQuery || '').trim();
    this.parts = [];
  }
  exact(value) { if (value) this.parts.push('"' + String(value).trim() + '"'); return this; }
  exclude(value) { if (value) this.parts.push('-' + String(value).trim()); return this; }
  site(value) { if (value) this.parts.push('site:' + String(value).trim()); return this; }
  inUrl(value) { if (value) this.parts.push('inurl:' + String(value).trim()); return this; }
  inTitle(value) { if (value) this.parts.push('intitle:' + String(value).trim()); return this; }
  fileType(value) { if (value) this.parts.push('filetype:' + String(value).replace(/^\./, '').trim()); return this; }
  after(value) { if (value) this.parts.push('after:' + String(value).trim()); return this; }
  before(value) { if (value) this.parts.push('before:' + String(value).trim()); return this; }
  instagramPosts() { return this.site('instagram.com/p/'); }
  instagramReels() { return this.site('instagram.com/reel/'); }
  instagramProfiles() { return this.site('instagram.com').exclude('inurl:/p/').exclude('inurl:/reel/'); }
  raw(value) { if (value) this.parts.push(String(value).trim()); return this; }
  build() { return [this.base, ...this.parts].filter(Boolean).join(' ').trim(); }
  toString() { return this.build(); }
}
