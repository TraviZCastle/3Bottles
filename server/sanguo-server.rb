#!/usr/bin/env ruby
# frozen_string_literal: true

require "webrick"
require "json"
require "digest"

PORT = 8765
BIND_ADDRESS = "0.0.0.0"
ROOT = File.expand_path("..", __dir__)
DATA_FILE = File.join(ROOT, "data", "cards.json")
HTML_FILE = File.join(ROOT, "web", "workbench.html")
MOBILE_HTML_FILE = File.join(ROOT, "web", "mobile.html")
UI_DIR = File.join(ROOT, "web", "ui")
PORTRAIT_DIR = File.join(ROOT, "assets", "portraits")

def set_cors(res)
  res["Access-Control-Allow-Origin"] = "*"
  res["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
  res["Access-Control-Allow-Headers"] = "Content-Type, If-Match, If-None-Match"
  res["Access-Control-Expose-Headers"] = "ETag"
  res["Cache-Control"] = "no-store"
end

server = WEBrick::HTTPServer.new(
  Port: PORT,
  BindAddress: BIND_ADDRESS,
  AccessLog: [],
  Logger: WEBrick::Log.new($stderr, WEBrick::Log::WARN)
)

pages = {
  "/" => MOBILE_HTML_FILE, "/mobile" => MOBILE_HTML_FILE, "/mobile/" => MOBILE_HTML_FILE,
  "/sanguo-mobile-demo.html" => MOBILE_HTML_FILE,
  "/workbench" => HTML_FILE, "/workbench/" => HTML_FILE,
  "/sanguo-drinking-cards.html" => HTML_FILE,
  "/settings" => File.join(UI_DIR, "settings.html"),
  "/settings/" => File.join(UI_DIR, "settings.html")
}
%w[card.js card.css settings.js settings.css].each do |asset|
  pages["/sanguo-ui/#{asset}"] = File.join(UI_DIR, asset)
end

server.mount_proc "/" do |req, res|
  file = pages[req.path]
  raise WEBrick::HTTPStatus::NotFound unless file && File.file?(file)
  res["Cache-Control"] = "no-store"
  res.content_type = WEBrick::HTTPUtils.mime_type(file, WEBrick::HTTPUtils::DefaultMimeTypes) + "; charset=utf-8"
  res.body = File.binread(file)
end

server.mount_proc "/sanguo-portraits" do |req, res|
  filename = req.path.delete_prefix("/sanguo-portraits/")
  if (match = filename.match(/\A[a-z][a-z0-9-]*(?:-thumb)?\.(webp|jpg|jpeg|png)\z/))
    portrait_file = File.join(PORTRAIT_DIR, filename)
    if File.file?(portrait_file)
      ext = match[1]
      res.content_type = case ext
                         when "webp" then "image/webp"
                         when "png" then "image/png"
                         else "image/jpeg"
                         end
      res["Cache-Control"] = "public, max-age=300"
      res.body = File.binread(portrait_file)
      next
    end
  end

  res.status = 404
  res.content_type = "text/plain; charset=utf-8"
  res.body = "Portrait not found"
end

# Apply only the chosen character's skill so concurrent saves on other cards are preserved.
def update_skill(records, edit)
  card = records.find { |row| row["id"] == edit["id"] }
  return [404, { error: "角色不存在" }] unless card && card["deep"]

  mode = card["deep"]
  return [409, { card: card }] unless edit["expected"] == mode

  selected = edit["selected"]
  custom = edit["custom"]
  valid_choice = selected == "custom" || ([0, 1, 2].include?(selected) && selected.is_a?(Integer))
  valid_custom = custom.is_a?(Hash) && %w[name desc].all? { |key| custom[key].is_a?(String) }
  return [400, { error: "无效的技能设置" }] unless valid_choice && valid_custom

  clean = { "name" => custom["name"].strip, "desc" => custom["desc"].strip }
  skill = selected == "custom" ? clean : Array(mode["options"])[selected]
  unless skill.is_a?(Hash) && %w[name desc].all? { |key| skill[key].is_a?(String) && !skill[key].strip.empty? }
    return [400, { error: "请填写技能名称和说明" }]
  end

  mode.merge!("selected" => selected, "custom" => clean, "confirmed" => true,
              "publishedSkill" => { "name" => skill["name"].strip, "desc" => skill["desc"].strip },
              "justUpdated" => false, "editingOptions" => false)
  [200, { card: card }]
end

deck_lock = Mutex.new
deck_changed = ConditionVariable.new
read_version = lambda do
  body = File.binread(DATA_FILE)
  [body, %("#{Digest::SHA256.hexdigest(body)}")]
end

server.mount_proc "/api/cards" do |req, res|
  set_cors(res)

  case req.request_method
  when "OPTIONS"
    res.status = 204
    res.body = ""
  when "GET"
    if File.exist?(DATA_FILE)
      known_version = req["If-None-Match"]
      body, version = deck_lock.synchronize do
        snapshot = read_version.call
        if req.query["watch"] == "1" && snapshot.last == known_version
          deck_changed.wait(deck_lock, 20)
          snapshot = read_version.call
        end
        snapshot
      end
      res["ETag"] = version
      res.status = version == known_version ? 304 : 200
      res.content_type = "application/json; charset=utf-8"
      res.body = body unless res.status == 304
    else
      res.status = 404
      res.content_type = "application/json; charset=utf-8"
      res.body = JSON.generate({ ok: false, error: "Data file not found" })
    end
  when "POST"
    begin
      body = req.body.to_s.force_encoding("UTF-8")
      parsed = JSON.parse(body)
      res.content_type = "application/json; charset=utf-8"
      deck_lock.synchronize do
        if parsed.is_a?(Hash)
          origin = req["Origin"]
          if origin && origin != "#{req.request_uri.scheme}://#{req['Host']}"
            res.status = 403
            res.body = JSON.generate({ error: "请从本服务的设置页保存" })
            next
          end
          records = JSON.parse(File.read(DATA_FILE, encoding: "UTF-8"))
          status, result = update_skill(records, parsed)
        elsif parsed.is_a?(Array) && !parsed.empty?
          if req["If-Match"] && req["If-Match"] != read_version.call.last
            res.status = 412
            res.body = JSON.generate({ error: "牌组已更新" })
            next
          end
          records = parsed
          status = 200
          result = { ok: true, count: records.length, savedAt: Time.now.strftime("%H:%M:%S") }
        else
          res.status = 400
          res.body = JSON.generate({ error: "无效的牌组数据" })
          next
        end

        res.status = status
        if status == 200
          updated = JSON.pretty_generate(records) + "\n"
          tmp_file = "#{DATA_FILE}.tmp"
          File.write(tmp_file, updated, encoding: "UTF-8")
          File.rename(tmp_file, DATA_FILE)
          res["ETag"] = %("#{Digest::SHA256.hexdigest(updated)}")
          deck_changed.broadcast
        end
        res.body = JSON.generate(result)
      end
    rescue JSON::ParserError => e
      res.status = 400
      res.content_type = "application/json; charset=utf-8"
      res.body = JSON.generate({ ok: false, error: "Invalid JSON: #{e.message}" })
    rescue StandardError => e
      res.status = 500
      res.content_type = "application/json; charset=utf-8"
      res.body = JSON.generate({ ok: false, error: e.message })
    end
  else
    res.status = 405
    res.content_type = "application/json; charset=utf-8"
    res.body = JSON.generate({ ok: false, error: "Method not allowed" })
  end
end

trap("INT") { server.shutdown }
trap("TERM") { server.shutdown }

puts "Sanguo Drinking Cards server listening on http://#{BIND_ADDRESS}:#{PORT}/"
server.start
