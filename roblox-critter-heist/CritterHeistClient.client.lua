--[[
	CRITTER HEIST - client (screen UI, shop, odds window, notifications).
	Put this in a LocalScript inside StarterPlayer > StarterPlayerScripts.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local MarketplaceService = game:GetService("MarketplaceService")
local TweenService = game:GetService("TweenService")

local player = Players.LocalPlayer
local shared = ReplicatedStorage:WaitForChild("CritterHeist")
local notifyRemote = shared:WaitForChild("Notify")
local rebirthRemote = shared:WaitForChild("Rebirth")
local shopFolder = shared:WaitForChild("Shop")
local raritiesFolder = shared:WaitForChild("Rarities")

local SUFFIXES = { "", "K", "M", "B", "T", "Qa", "Qi" }
local function fmt(n)
	n = math.floor(n or 0)
	local value, i = n, 1
	while math.abs(value) >= 1000 and i < #SUFFIXES do
		value /= 1000
		i += 1
	end
	if i == 1 then
		return tostring(n)
	end
	local text = string.format("%.1f%s", value, SUFFIXES[i])
	text = text:gsub("%.0(%a+)$", "%1")
	return text
end

local function clock(seconds)
	seconds = math.max(0, math.floor(seconds or 0))
	return string.format("%d:%02d", seconds // 60, seconds % 60)
end

---------------------------------------------------------------------------
-- UI helpers
---------------------------------------------------------------------------
local gui = Instance.new("ScreenGui")
gui.Name = "CritterHeistUI"
gui.ResetOnSpawn = false
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
gui.Parent = player:WaitForChild("PlayerGui")

local function round(instance, radius)
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, radius or 12)
	corner.Parent = instance
end

local function stroke(instance, color, thickness)
	local s = Instance.new("UIStroke")
	s.Color = color or Color3.new(0, 0, 0)
	s.Thickness = thickness or 2
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Parent = instance
end

local function frame(parent, size, position, color)
	local f = Instance.new("Frame")
	f.Size = size
	f.Position = position
	f.BackgroundColor3 = color or Color3.fromRGB(30, 30, 45)
	f.BackgroundTransparency = 0.1
	f.Parent = parent
	round(f)
	return f
end

local function text(parent, value, size, position, color)
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = size
	label.Position = position
	label.Font = Enum.Font.FredokaOne
	label.TextScaled = true
	label.TextColor3 = color or Color3.new(1, 1, 1)
	label.Text = value
	label.Parent = parent
	return label
end

local function button(parent, value, size, position, color)
	local b = Instance.new("TextButton")
	b.Size = size
	b.Position = position
	b.BackgroundColor3 = color
	b.Font = Enum.Font.FredokaOne
	b.TextScaled = true
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Text = value
	b.AutoButtonColor = true
	b.Parent = parent
	round(b)
	stroke(b, Color3.new(0, 0, 0), 2)
	return b
end

---------------------------------------------------------------------------
-- Money panel (top left)
---------------------------------------------------------------------------
local moneyPanel = frame(gui, UDim2.new(0, 240, 0, 86), UDim2.new(0, 10, 0, 10))
local moneyLabel = text(moneyPanel, "$0", UDim2.new(1, -16, 0, 46), UDim2.new(0, 8, 0, 4), Color3.fromRGB(120, 255, 140))
local incomeLabel = text(moneyPanel, "+$0/s", UDim2.new(1, -16, 0, 28), UDim2.new(0, 8, 0, 52), Color3.fromRGB(200, 255, 210))

local statusPanel = frame(gui, UDim2.new(0, 240, 0, 58), UDim2.new(0, 10, 0, 102))
local luckLabel = text(statusPanel, "", UDim2.new(1, -16, 0, 26), UDim2.new(0, 8, 0, 3), Color3.fromRGB(150, 255, 200))
local rainLabel = text(statusPanel, "", UDim2.new(1, -16, 0, 24), UDim2.new(0, 8, 0, 31), Color3.fromRGB(220, 220, 255))

---------------------------------------------------------------------------
-- Buttons (left side)
---------------------------------------------------------------------------
local shopButton = button(gui, "SHOP", UDim2.new(0, 115, 0, 54), UDim2.new(0, 10, 0, 172), Color3.fromRGB(255, 170, 30))
local oddsButton = button(gui, "ODDS", UDim2.new(0, 115, 0, 54), UDim2.new(0, 135, 0, 172), Color3.fromRGB(60, 150, 255))
local rebirthButton = button(gui, "REBIRTH", UDim2.new(0, 240, 0, 54), UDim2.new(0, 10, 0, 234), Color3.fromRGB(170, 90, 255))

---------------------------------------------------------------------------
-- Notifications (top center)
---------------------------------------------------------------------------
local toastHolder = Instance.new("Frame")
toastHolder.BackgroundTransparency = 1
toastHolder.Size = UDim2.new(0, 560, 0, 200)
toastHolder.Position = UDim2.new(0.5, -280, 0, 8)
toastHolder.Parent = gui
local toastLayout = Instance.new("UIListLayout")
toastLayout.Padding = UDim.new(0, 6)
toastLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center
toastLayout.Parent = toastHolder

local function toast(message, color)
	local label = text(toastHolder, message, UDim2.new(1, 0, 0, 34), UDim2.new(), color)
	label.BackgroundColor3 = Color3.fromRGB(20, 20, 30)
	label.BackgroundTransparency = 0.25
	label.TextStrokeTransparency = 0.3
	round(label, 8)
	while #toastHolder:GetChildren() > 5 do
		for _, child in toastHolder:GetChildren() do
			if child:IsA("TextLabel") and child ~= label then
				child:Destroy()
				break
			end
		end
	end
	task.delay(3.5, function()
		local tween = TweenService:Create(label, TweenInfo.new(0.5), { TextTransparency = 1, BackgroundTransparency = 1, TextStrokeTransparency = 1 })
		tween:Play()
		tween.Completed:Wait()
		label:Destroy()
	end)
end
notifyRemote.OnClientEvent:Connect(toast)

---------------------------------------------------------------------------
-- Popup windows
---------------------------------------------------------------------------
local function popup(title, color)
	local window = frame(gui, UDim2.new(0, 520, 0, 420), UDim2.new(0.5, -260, 0.5, -210), Color3.fromRGB(25, 25, 40))
	window.Visible = false
	stroke(window, color, 3)
	text(window, title, UDim2.new(1, -80, 0, 44), UDim2.new(0, 16, 0, 8), color)
	local close = button(window, "X", UDim2.new(0, 44, 0, 44), UDim2.new(1, -54, 0, 8), Color3.fromRGB(220, 60, 60))
	close.Activated:Connect(function()
		window.Visible = false
	end)
	local list = Instance.new("ScrollingFrame")
	list.Size = UDim2.new(1, -24, 1, -70)
	list.Position = UDim2.new(0, 12, 0, 60)
	list.BackgroundTransparency = 1
	list.ScrollBarThickness = 8
	list.AutomaticCanvasSize = Enum.AutomaticSize.Y
	list.CanvasSize = UDim2.new()
	list.Parent = window
	local layout = Instance.new("UIListLayout")
	layout.Padding = UDim.new(0, 8)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = list
	return window, list
end

---------------------------------------------------------------------------
-- Shop
---------------------------------------------------------------------------
local shopWindow, shopList = popup("SHOP", Color3.fromRGB(255, 190, 60))
local shopRows = {}

local function buildShop()
	local items = shopFolder:GetChildren()
	table.sort(items, function(a, b)
		return (a:GetAttribute("Order") or 0) < (b:GetAttribute("Order") or 0)
	end)
	for _, item in items do
		local isPass = item:GetAttribute("Kind") == "Pass"
		local row = frame(shopList, UDim2.new(1, -12, 0, 86), UDim2.new(), Color3.fromRGB(45, 45, 65))
		row.LayoutOrder = item:GetAttribute("Order") or 0
		text(row, item:GetAttribute("Title"), UDim2.new(1, -150, 0, 30), UDim2.new(0, 10, 0, 6), isPass and Color3.fromRGB(255, 220, 90) or Color3.fromRGB(120, 255, 160)).TextXAlignment = Enum.TextXAlignment.Left
		local desc = text(row, item:GetAttribute("Desc"), UDim2.new(1, -150, 0, 42), UDim2.new(0, 10, 0, 38), Color3.fromRGB(220, 220, 230))
		desc.TextXAlignment = Enum.TextXAlignment.Left
		desc.TextWrapped = true
		local buy = button(row, "...", UDim2.new(0, 120, 0, 50), UDim2.new(1, -130, 0.5, -25), Color3.fromRGB(40, 180, 80))
		shopRows[item.Name] = { button = buy, isPass = isPass, id = item.Value }

		if item.Value == 0 then
			buy.Text = "Soon"
			buy.BackgroundColor3 = Color3.fromRGB(90, 90, 100)
		else
			task.spawn(function()
				local ok, info = pcall(
					MarketplaceService.GetProductInfo,
					MarketplaceService,
					item.Value,
					isPass and Enum.InfoType.GamePass or Enum.InfoType.Product
				)
				if ok and info and info.PriceInRobux then
					buy:SetAttribute("Price", "R$ " .. info.PriceInRobux)
				else
					buy:SetAttribute("Price", "Buy")
				end
			end)
		end

		buy.Activated:Connect(function()
			if item.Value == 0 then
				toast("This item is not set up yet.", Color3.fromRGB(200, 200, 200))
				return
			end
			if isPass then
				if player:GetAttribute("Pass_" .. item.Name) then
					return
				end
				MarketplaceService:PromptGamePassPurchase(player, item.Value)
			else
				if item.Name == "SERVER_LUCK" and player:GetAttribute("RandomItemsRestricted") then
					toast("This item is not available in your region.", Color3.fromRGB(255, 150, 150))
					return
				end
				MarketplaceService:PromptProductPurchase(player, item.Value)
			end
		end)
	end
end
buildShop()

local function refreshShop()
	for key, row in shopRows do
		if row.id ~= 0 then
			if row.isPass and player:GetAttribute("Pass_" .. key) then
				row.button.Text = "OWNED"
				row.button.BackgroundColor3 = Color3.fromRGB(90, 90, 100)
			elseif key == "SERVER_LUCK" and player:GetAttribute("RandomItemsRestricted") then
				row.button.Text = "N/A"
				row.button.BackgroundColor3 = Color3.fromRGB(90, 90, 100)
			else
				row.button.Text = row.button:GetAttribute("Price") or "..."
			end
		end
	end
end

shopButton.Activated:Connect(function()
	shopWindow.Visible = not shopWindow.Visible
end)

---------------------------------------------------------------------------
-- Odds window: shows the CURRENT chance of each rarity on the belt
---------------------------------------------------------------------------
local oddsWindow, oddsList = popup("BELT ODDS (live)", Color3.fromRGB(90, 170, 255))
local oddsNote = text(oddsList, "", UDim2.new(1, -12, 0, 30), UDim2.new(), Color3.fromRGB(200, 220, 255))
oddsNote.LayoutOrder = 0
local oddsRows = {}
for _, rarity in raritiesFolder:GetChildren() do
	local index = rarity:GetAttribute("Index")
	local row = frame(oddsList, UDim2.new(1, -12, 0, 40), UDim2.new(), Color3.fromRGB(45, 45, 65))
	row.LayoutOrder = index
	text(row, rarity.Name, UDim2.new(0.6, 0, 1, -8), UDim2.new(0, 10, 0, 4), rarity:GetAttribute("Color")).TextXAlignment = Enum.TextXAlignment.Left
	local value = text(row, "", UDim2.new(0.35, 0, 1, -8), UDim2.new(0.62, 0, 0, 4))
	value.TextXAlignment = Enum.TextXAlignment.Right
	oddsRows[index] = { weight = rarity.Value, label = value }
end

local function refreshOdds()
	local luck = shared:GetAttribute("Luck") or 1
	local from = shared:GetAttribute("LuckFromRarity") or 3
	local total = 0
	local weights = {}
	for index, row in oddsRows do
		weights[index] = row.weight * (index >= from and luck or 1)
		total += weights[index]
	end
	for index, row in oddsRows do
		row.label.Text = string.format("%.2f%%", weights[index] / total * 100)
	end
	oddsNote.Text = luck > 1 and ("Luck x" .. luck .. " is active right now!") or "Normal luck"
end

oddsButton.Activated:Connect(function()
	oddsWindow.Visible = not oddsWindow.Visible
end)

---------------------------------------------------------------------------
-- Rebirth (click twice to confirm)
---------------------------------------------------------------------------
local confirmUntil = 0
rebirthButton.Activated:Connect(function()
	local money = player:GetAttribute("Money") or 0
	local cost = player:GetAttribute("RebirthCost") or 0
	if money < cost then
		toast("Rebirth needs $" .. fmt(cost), Color3.fromRGB(255, 150, 150))
		return
	end
	if os.clock() < confirmUntil then
		confirmUntil = 0
		rebirthRemote:FireServer()
	else
		confirmUntil = os.clock() + 3
		toast("Click REBIRTH again to confirm. You lose money and critters but earn +50% forever!", Color3.fromRGB(210, 160, 255))
	end
end)

---------------------------------------------------------------------------
-- Show "Steal" on other people's critters and "Sell" on your own
---------------------------------------------------------------------------
local function setupPrompt(prompt)
	if not prompt:IsA("ProximityPrompt") then
		return
	end
	local kind = prompt:GetAttribute("Kind")
	local ownerId = prompt:GetAttribute("OwnerId")
	if kind == "Steal" then
		prompt.Enabled = ownerId ~= player.UserId
	elseif kind == "Sell" then
		prompt.Enabled = ownerId == player.UserId
	end
end
for _, descendant in workspace:GetDescendants() do
	setupPrompt(descendant)
end
workspace.DescendantAdded:Connect(setupPrompt)

---------------------------------------------------------------------------
-- Update the screen
---------------------------------------------------------------------------
while true do
	moneyLabel.Text = "$" .. fmt(player:GetAttribute("Money"))
	incomeLabel.Text = "+$" .. fmt(player:GetAttribute("Income")) .. "/s"

	local luck = shared:GetAttribute("Luck") or 1
	local boostLeft = shared:GetAttribute("BoostLeft") or 0
	if boostLeft > 0 then
		luckLabel.Text = "Luck x" .. luck .. "  (" .. clock(boostLeft) .. ")"
	elseif luck > 1 then
		luckLabel.Text = "Luck x" .. luck
	else
		luckLabel.Text = "Luck x1"
	end
	local rainSeconds = shared:GetAttribute("RainSeconds") or 0
	if shared:GetAttribute("RainActive") then
		rainLabel.Text = "LUCKY RAIN! " .. clock(rainSeconds)
	else
		rainLabel.Text = "Lucky Rain in " .. clock(rainSeconds)
	end
	local shieldLeft = player:GetAttribute("ShieldLeft") or 0
	if shieldLeft > 0 then
		rainLabel.Text = "Shield " .. clock(shieldLeft) .. "  |  " .. rainLabel.Text
	end

	local money = player:GetAttribute("Money") or 0
	local cost = player:GetAttribute("RebirthCost") or 1
	rebirthButton.Text = money >= cost and "REBIRTH READY!" or ("REBIRTH  " .. math.floor(math.min(money / cost, 1) * 100) .. "%")

	refreshShop()
	refreshOdds()
	task.wait(0.25)
end
