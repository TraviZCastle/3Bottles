#!/usr/bin/env ruby
# frozen_string_literal: true

require "fileutils"
require "json"

ROOT = File.expand_path("..", __dir__)
DIST = File.join(ROOT, "dist")
DATA_FILE = File.join(ROOT, "data", "cards.json")
PORTRAITS_SRC = File.join(ROOT, "assets", "portraits")

FileUtils.rm_rf(DIST)
FileUtils.mkdir_p(File.join(DIST, "api"))
FileUtils.mkdir_p(File.join(DIST, "sanguo-ui"))
FileUtils.mkdir_p(File.join(DIST, "sanguo-portraits"))

# 1. Pages & shared UI assets
FileUtils.cp(File.join(ROOT, "web", "mobile.html"), File.join(DIST, "index.html"))
%w[card.css card.js settings.html settings.css settings.js].each do |f|
  FileUtils.cp(File.join(ROOT, "web", "ui", f), File.join(DIST, "sanguo-ui", f))
end

# 2. Static deck JSON
FileUtils.cp(DATA_FILE, File.join(DIST, "api", "cards.json"))

# 3. Netlify _redirects & _headers in publish dir (works for both CLI & manual/ZIP deploys)
File.write(File.join(DIST, "_redirects"), <<~REDIR)
  /mobile      /index.html              200
  /mobile/     /index.html              200
  /settings    /sanguo-ui/settings.html 200
  /settings/   /sanguo-ui/settings.html 200
REDIR

File.write(File.join(DIST, "_headers"), <<~HDR)
  /sanguo-portraits/*
    Cache-Control: public, max-age=31536000, immutable
  /api/cards*
    Content-Type: application/json; charset=utf-8
    Cache-Control: no-cache
HDR

# 4. Copy UI card chrome + exact active portraits for all 40 cards (matching web/ui/card.js)
chrome = %w[card-back.webp card-frame.webp card-plaque.webp pennant-weave.webp]
chrome.each do |asset|
  src = File.join(PORTRAITS_SRC, asset)
  FileUtils.cp(src, File.join(DIST, "sanguo-portraits", asset))
end

defaults = {
  "zhoutai" => "redraw", "menghuo" => "hall",
  "guanyu" => "antigravity", "zhugeliang" => "antigravity", "pangtong" => "antigravity"
}
suffixes = { "original" => "", "redraw" => "v2", "revised" => "v3" }
overrides = {
  "zhoutai" => { "redraw-original" => "v2", "redraw" => "-sober" },
  "diaochan" => { "original-draft" => "", "original" => "-light" }
}

cards = JSON.parse(File.read(DATA_FILE, encoding: "UTF-8"))
copied = 0
missing = []

cards.each do |card|
  id = card["id"]
  next if card["isUserAdded"] || !id.match?(/\A[a-z][a-z0-9-]*\z/)
  edition = card["portraitEdition"]
  edition = defaults[id] || "original" if edition.nil? || edition.empty?
  suffix = if overrides.dig(id, edition)
             overrides[id][edition]
           elsif suffixes.key?(edition)
             suffixes[edition]
           else
             "-#{edition}"
           end
  ext = edition == "antigravity" ? "jpg" : "webp"
  filename = "#{id}#{suffix}.#{ext}"
  src = File.join(PORTRAITS_SRC, filename)
  if File.file?(src)
    FileUtils.cp(src, File.join(DIST, "sanguo-portraits", filename))
    copied += 1
  else
    missing << filename
  end
end

raise "Missing portraits: #{missing.inspect}" unless missing.empty?

puts "BUILD_OK | dist=#{DIST} | portraits=#{copied} + #{chrome.size} chrome | total_cards=#{cards.size}"
